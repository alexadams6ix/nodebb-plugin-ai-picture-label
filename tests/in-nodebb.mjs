// Uses the plugin the way people do, in a forum that runs: node tests/in-nodebb.mjs <address> <folder of NodeBB> [folder for screenshots]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import puppeteer from 'puppeteer-core';

const [, , forum, home, shots = '.'] = process.argv;
const require = createRequire(import.meta.url);
const aiMark = require('../lib/ai-mark.js');
const pictures = new URL('./pictures/', import.meta.url);
const version = JSON.parse(fs.readFileSync(path.join(home, 'package.json'), 'utf8')).version;
fs.mkdirSync(shots, { recursive: true });

const cookies = new Map();
async function call(address, options = {}) {
	const response = await fetch(forum + address, {
		redirect: 'manual',
		...options,
		headers: { cookie: [...cookies].map(pair => pair.join('=')).join('; '), ...options.headers },
	});
	for (const line of response.headers.getSetCookie()) {
		const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
		cookies.set(name, value);
	}
	const text = await response.text();
	assert.ok(response.status < 400, `${options.method || 'GET'} ${address}: ${response.status} ${text.slice(0, 300)}`);
	return text.startsWith('{') ? JSON.parse(text) : text;
}
const token = async () => ({ 'x-csrf-token': (await call('/api/config')).csrf_token });
const post = async (address, body) => await call(address, {
	method: 'POST',
	body: body instanceof FormData ? body : JSON.stringify(body),
	headers: { ...await token(), ...(body instanceof FormData ? {} : { 'content-type': 'application/json' }) },
});
async function upload(name) {
	const form = new FormData();
	const type = `image/${name.split('.').pop().replace('jpg', 'jpeg')}`;
	form.append('files[]', new File([fs.readFileSync(new URL(name, pictures))], name, { type }));
	return (await post('/api/post/upload', form)).response.images[0].url;
}
const topic = async (title, content) => (await post('/api/v3/topics', { cid: 2, title, content })).response.tid;
const shown = async tid => (await call(`/api/topic/${tid}`)).posts[0].content;
const linesOf = html => [...html.matchAll(/<img[^>]*>(?:<span class="ai-picture-label" title="([^"]*)">([^<]*)<\/span>)?/g)].map(([, from, words]) => (words ? `${words} | ${from}` : ''));

let done = 0;
async function check(what, run) {
	await run();
	done += 1;
	console.log(`✔ ${what}`);
}

console.log(`NodeBB ${version}`);
await post('/login', { username: 'admin', password: process.env.FORUM_PASSWORD });

const names = ['room.jpg', 'honey.webp', 'plain.png', 'signed.png', 'wide.jpg'];
const urls = {};
await check('five pictures arrive', async () => {
	for (const name of names) {
		urls[name] = await upload(name);
	}
});

await check('NodeBB has taken every note out of the files, so nobody could read the mark from them any more', () => {
	for (const name of names) {
		const stored = path.join(home, 'public/uploads/files', path.posix.basename(urls[name]));
		assert.ok(fs.existsSync(stored), stored);
		assert.equal(aiMark(fs.readFileSync(stored)), null, name);
	}
	assert.equal(aiMark(fs.readFileSync(new URL('room.jpg', pictures))).status, 'generated');
});

let tid;
const expected = [
	'Made with AI | The picture file says so: IPTC photo metadata',
	'Changed with AI | The picture file says so: IPTC photo metadata',
	'',
	'Made with AI | The picture file says so: Content Credentials',
	'Made with AI | The picture file says so: IPTC photo metadata',
];
await check('a post shows the line under the right pictures', async () => {
	tid = await topic('Which photo should we take for the shop?', `First the room:\n\n![room](${urls['room.jpg']})\n\nThen the honey:\n\n![honey](${urls['honey.webp']})\n\nThis one I took myself:\n\n![mine](${urls['plain.png']})\n\nTwo more: ![signed](${urls['signed.png']}) ![wide](${urls['wide.jpg']})`);
	assert.deepEqual(linesOf(await shown(tid)), expected);
});

await check('a picture that NodeBB made smaller keeps its line', () => {
	assert.match(urls['wide.jpg'], /-resized\.jpg$/);
});

await check('the line follows the language of the forum, and is English in a language the plugin does not know', async () => {
	const words = { de: 'Mit KI erstellt', ja: 'Made with AI', 'en-GB': 'Made with AI' };
	for (const [value, line] of Object.entries(words)) {
		await call('/api/v3/admin/settings/defaultLang', {
			method: 'PUT', body: JSON.stringify({ value }), headers: { ...await token(), 'content-type': 'application/json' },
		});
		assert.equal(linesOf(await shown(tid))[0].split(' | ')[0], line, value);
	}
});

await check('a picture from another website and one with a made-up name get no line', async () => {
	const html = await shown(await topic('Pictures from elsewhere', `![a](https://example.com/assets/uploads/files/${path.posix.basename(urls['room.jpg'])}) ![b](/assets/uploads/files/1-nobody.png)`));
	assert.deepEqual(linesOf(html), ['', '']);
});

await check('a chat message shows the line too', async () => {
	const { uid } = (await post('/api/v3/users', { username: 'robin', password: process.env.FORUM_PASSWORD })).response;
	const { roomId } = (await post('/api/v3/chats', { uids: [uid] })).response;
	await post(`/api/v3/chats/${roomId}`, { message: `![room](${urls['room.jpg']}) ![mine](${urls['plain.png']})` });
	const { messages } = (await call(`/api/v3/chats/${roomId}/messages`)).response;
	assert.deepEqual(linesOf(messages.at(-1).content), [expected[0], '']);
});

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', error => errors.push(String(error)));
await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
await browser.setCookie(...[...cookies].map(([name, value]) => ({ name, value, domain: new URL(forum).hostname, path: '/' })));
const text = selector => page.$$eval(selector, all => all.map(one => one.textContent.trim()));

await check('people see the lines in the browser, under the picture', async () => {
	await page.goto(`${forum}/topic/${tid}`, { waitUntil: 'networkidle2' });
	assert.deepEqual(await text('[component="post/content"] .ai-picture-label'), expected.filter(Boolean).map(line => line.split(' | ')[0]));
	const gaps = await page.$$eval('[component="post/content"] .ai-picture-label', all => all.map((line) => {
		const picture = [...document.querySelectorAll('[component="post/content"] img')].filter(img => img.compareDocumentPosition(line) & 4).pop();
		return Math.round(line.getBoundingClientRect().top - picture.getBoundingClientRect().bottom);
	}));
	assert.ok(gaps.every(gap => gap >= 0 && gap < 24), `gaps ${gaps}`);
	await page.screenshot({ path: path.join(shots, 'topic.png') });
	await (await page.$('[component="post/content"]')).screenshot({ path: path.join(shots, 'post.png') });
	await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
	await page.$eval('[component="post/content"] .ai-picture-label', line => line.scrollIntoView({ block: 'center' }));
	await new Promise((resolve) => { setTimeout(resolve, 600); });
	await page.screenshot({ path: path.join(shots, 'topic-phone.png') });
	await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 2 });
});

await check('the settings page saves other words, and old posts show them at once', async () => {
	await page.goto(`${forum}/admin/plugins/ai-picture-label`, { waitUntil: 'networkidle2' });
	await page.waitForSelector('#generated');
	await page.screenshot({ path: path.join(shots, 'settings.png') });
	const settingsText = (await text('.ai-picture-label-settings')).join(' ');
	assert.match(settingsText, /Many programs write into a picture that it was made with AI\./);
	assert.ok(!settingsText.includes('[['), settingsText);
	await page.type('#generated', 'AI picture <3');
	await page.click('#onlyGenerated');
	await page.click('#save');
	const until = Date.now() + 15000;
	let lines;
	do {
		await new Promise((resolve) => { setTimeout(resolve, 500); });
		lines = linesOf(await shown(tid)).map(line => line.split(' | ')[0]);
	} while (lines[0] === 'Made with AI' && Date.now() < until);
	assert.deepEqual(lines.map(line => line.replace('&#60;', '<').replace('&lt;', '<')), ['AI picture <3', '', '', 'AI picture <3', 'AI picture <3']);
});

await check('no error in the browser', () => assert.deepEqual(errors, []));
await browser.close();
console.log(`${done} of 10 checks passed in NodeBB ${version}`);
