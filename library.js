'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');

const nconf = require.main.require('nconf');
const sharp = require.main.require('sharp');
const winston = require.main.require('winston');
const db = require.main.require('./src/database');
const meta = require.main.require('./src/meta');
const postCache = require.main.require('./src/posts/cache');
const routeHelpers = require.main.require('./src/routes/helpers');
const translator = require.main.require('./src/translator');

const aiMark = require('./lib/ai-mark');
const { addLabels, pictureNames } = require('./lib/label');

const ID = 'ai-picture-label';
const keyOf = name => `${ID}:${name}`;

/** Marks of pictures that are on their way in: the path of the file as it arrived, and its mark. */
const arriving = new Map();
const MOST_ARRIVING = 1000;

const plugin = module.exports;

plugin.init = async function ({ router }) {
	routeHelpers.setupAdminPageRoute(router, `/admin/plugins/${ID}`, (req, res) => {
		res.render(`admin/plugins/${ID}`, { title: '[[ai-picture-label:title]]' });
	});
};

plugin.addToMenu = async function (header) {
	header.plugins.push({ route: `/plugins/${ID}`, icon: 'fa-tag', name: '[[ai-picture-label:title]]' });
	return header;
};

/**
 * NodeBB asks for the size of a picture before it does anything else with it. A moment later it removes every note from
 * the file, and the AI mark with them.
 */
plugin.onSize = async function (data) {
	if (!path.resolve(data.path).startsWith(path.resolve(nconf.get('upload_path')) + path.sep)) {
		try {
			const mark = aiMark(await fs.readFile(data.path));
			if (mark) {
				arriving.set(data.path, mark);
			}
			if (arriving.size > MOST_ARRIVING) {
				arriving.delete(arriving.keys().next().value);
			}
		} catch (err) {
			winston.warn(`[plugins/${ID}] ${err.message}`);
		}
	}
	// Whoever listens to this hook has to answer the question.
	if (!data.width || !data.height) {
		const { width, height } = await sharp(data.path, { failOn: 'error' }).metadata();
		Object.assign(data, { width, height });
	}
	return data;
};

plugin.onStored = async function (data) {
	const from = data.uploadedFile && data.uploadedFile.path;
	const mark = arriving.get(from);
	if (mark) {
		arriving.delete(from);
		await db.setObject(keyOf(path.posix.basename(data.storedFile.url)), mark);
	}
	return data;
};

plugin.onPost = async function (data) {
	if (data.postData && (!data.type || data.type === 'default')) {
		data.postData.content = await label(data.postData.content);
	}
	return data;
};

plugin.onText = async html => await label(html);

/** Posts are kept ready to show: with new words they have to be made again. */
plugin.onSettings = async function ({ plugin: id }) {
	if (id === ID) {
		postCache.reset();
	}
};

async function label(html) {
	const names = pictureNames(html, nconf.get('url'));
	if (!names.length) {
		return html;
	}
	const marks = await db.getObjects(names.map(keyOf));
	if (!marks.some(Boolean)) {
		return html;
	}
	const settings = await meta.settings.get(ID);
	const word = async key => settings[key] || await translator.translate(`[[ai-picture-label:${key}]]`, meta.config.defaultLang || 'en-GB');
	const words = {
		generated: await word('generated'),
		altered: settings.onlyGenerated === 'on' ? '' : await word('altered'),
		source: await word('source'),
	};
	return addLabels(html, nconf.get('url'), new Map(names.map((name, i) => [name, marks[i]])), words);
}
