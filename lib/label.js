'use strict';

const PICTURE = /<img\b[^>]*>/gi;
const FOLDER = '/assets/uploads/files/';

/** The name under which this forum stored a picture, or null for a picture from anywhere else. */
function nameOf(tag, forum) {
	const src = (/\ssrc="([^"]*)"/i.exec(tag) || [])[1];
	if (!src || !(src.startsWith(`${forum}/`) || /^\/(?!\/)/.test(src)) || !src.includes(FOLDER)) {
		return null;
	}
	const name = src.slice(src.indexOf(FOLDER) + FOLDER.length).replace(/[?#].*$/, '').replaceAll('&amp;', '&');
	try {
		// A picture that was made smaller stands beside the original one.
		return decodeURIComponent(name).replace(/-resized(\.[^.]+)$/, '$1');
	} catch {
		return null;
	}
}

/** The names of all pictures in a post that this forum stores. */
function pictureNames(html, forum) {
	const names = [...String(html || '').matchAll(PICTURE)].map(([tag]) => nameOf(tag, forum));
	return [...new Set(names.filter(Boolean))];
}

const escape = words => words.replace(/[&<>"'[\]]/g, sign => `&#${sign.charCodeAt(0)};`);

/**
 * Writes a line under each picture that has a mark.
 *
 * @param {string} html a post, ready to show
 * @param {string} forum the address of the forum
 * @param {Map<string, {status: string, source: string} | null>} marks for each name of a picture
 * @param {{generated: string, altered: string, source: string}} words without a word, there is no line
 */
function addLabels(html, forum, marks, words) {
	return html.replace(PICTURE, (tag) => {
		const mark = marks.get(nameOf(tag, forum));
		const word = mark && words[mark.status];
		return word ?
			`${tag}<span class="ai-picture-label" title="${escape(`${words.source}: ${mark.source}`)}">${escape(word)}</span>` :
			tag;
	});
}

module.exports = { addLabels, pictureNames };
