'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { addLabels, pictureNames } = require('../lib/label');

const FORUM = 'https://forum.example/community';
const words = { generated: 'Made with AI', altered: 'Changed with AI', source: 'The file says so' };
const mark = (status, source = 'IPTC photo metadata') => ({ status, source });
const img = (src, more = '') => `<img src="${src}" alt="x"${more} />`;

test('knows the pictures this forum stores', () => {
	const own = [
		'/assets/uploads/files/1-fox.png',
		'/community/assets/uploads/files/2-fox.png?v=1',
		`${FORUM}/assets/uploads/files/3-fox-resized.jpeg`,
		'/assets/uploads/files/4-r%C3%A4v.webp',
		'/assets/uploads/files/1-fox.png',
	];
	const others = [
		'https://other.example/assets/uploads/files/5-fox.png',
		'//other.example/assets/uploads/files/6-fox.png',
		'/assets/uploads/profile/7-fox.png',
		'/assets/uploads/files/%E0%A4%A',
		'data:image/png;base64,/assets/uploads/files/8',
	];
	assert.deepEqual(pictureNames([...own, ...others].map(src => img(src)).join('<p>text</p>'), FORUM), ['1-fox.png', '2-fox.png', '3-fox.jpeg', '4-räv.webp']);
	assert.deepEqual(pictureNames(undefined, FORUM), []);
	assert.deepEqual(pictureNames('<p>/assets/uploads/files/1-fox.png</p>', FORUM), []);
});

test('writes a line under pictures with a mark, and changes nothing else', () => {
	const html = `<p>One ${img('/assets/uploads/files/1.png')} two</p><a href="#">${img('/assets/uploads/files/2.png')}</a>${img('/assets/uploads/files/3.png')}`;
	const marks = new Map([['1.png', mark('generated')], ['2.png', mark('altered', 'Content Credentials')], ['3.png', null]]);
	assert.equal(addLabels(html, FORUM, marks, words), `<p>One ${img('/assets/uploads/files/1.png')}` +
		'<span class="ai-picture-label" title="The file says so: IPTC photo metadata">Made with AI</span> two</p>' +
		`<a href="#">${img('/assets/uploads/files/2.png')}<span class="ai-picture-label" title="The file says so: Content Credentials">Changed with AI</span></a>` +
		img('/assets/uploads/files/3.png'));
});

test('without a word there is no line', () => {
	const html = img('/assets/uploads/files/2.png');
	assert.equal(addLabels(html, FORUM, new Map([['2.png', mark('altered')]]), { ...words, altered: '' }), html);
});

test('words cannot bring HTML or a translation key into a post', () => {
	const html = addLabels(img('/assets/uploads/files/1.png'), FORUM, new Map([['1.png', mark('generated')]]), { ...words, generated: '<b>"AI"</b> [[x:y]]' });
	assert.ok(html.endsWith('>&#60;b&#62;&#34;AI&#34;&#60;/b&#62; &#91;&#91;x:y&#93;&#93;</span>'));
});
