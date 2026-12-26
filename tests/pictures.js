'use strict';

// Small picture files that hold nothing but notes, built byte by byte. Each string has one character for each byte.

const zlib = require('node:zlib');

const SOURCE = 'http://cv.iptc.org/newscodes/digitalsourcetype/';

function be(value, bytes = 4) {
	return Array.from({ length: bytes }, (_, i) => String.fromCharCode(Math.floor(value / (256 ** (bytes - 1 - i))) % 256)).join('');
}
const le = value => [...be(value)].reverse().join('');
const pack = words => zlib.deflateSync(Buffer.from(words, 'latin1')).toString('latin1');

/** A record of Content Credentials with one step for each source type, in CBOR as programs write it. */
function credentials(...sourceTypes) {
	const steps = sourceTypes.map((sourceType) => {
		const link = SOURCE + sourceType;
		// The next key starts with a byte that is a letter as well.
		return `\x71digitalSourceType\x78${String.fromCharCode(link.length)}${link}\x6dsoftwareAgent\x64Test`;
	}).join('');
	return `${be(8 + steps.length)}jumb${steps}`;
}

function xmp(attributes = '', properties = '') {
	return '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
		'<rdf:Description rdf:about="" xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"' +
		` xmlns:TC260="http://www.tc260.org.cn/ns/AIGC/1.0/" ${attributes}>${properties}</rdf:Description></rdf:RDF></x:xmpmeta>`;
}

const segment = (marker, note) => `\xFF${String.fromCharCode(marker)}${be(note.length + 2, 2)}${note}`;
const jpeg = (...segments) => `\xFF\xD8${segment(0xE0, 'JFIF\0\x01\x01\0\0\x01\0\x01\0\0')}${segments.join('')}\xFF\xDA\0\x02pixels\xFF\xD9`;

/** Content Credentials in a JPEG are cut into pieces, and each repeats the head of the box. */
function jpegWithCredentials(box, size) {
	const pieces = [];
	for (let at = 8; at < box.length; at += size) {
		pieces.push(segment(0xEB, `JP${be(1, 2)}${be(pieces.length + 1)}${box.slice(0, 8)}${box.slice(at, at + size)}`));
	}
	return jpeg(...pieces);
}

const chunk = (kind, note) => `${be(note.length)}${kind}${note}${be(zlib.crc32(Buffer.from(kind + note, 'latin1')))}`;
const png = (...chunks) => `\x89PNG\r\n\x1A\n${chunk('IHDR', '\0'.repeat(13))}${chunks.join('')}${chunk('IDAT', 'pixels')}${chunk('IEND', '')}`;

function webp(kind, note) {
	const chunks = `VP8 ${le(5)}pixel\0${kind}${le(note.length)}${note}${note.length % 2 ? '\0' : ''}`;
	return `RIFF${le(4 + chunks.length)}WEBP${chunks}`;
}

const box = (kind, content) => `${be(8 + content.length)}${kind}${content}`;
const avif = (...boxes) => `${box('ftyp', 'avif\0\0\0\0mif1')}${boxes.join('')}${box('mdat', 'pixels')}`;

/** The way ImageMagick keeps a note in a PNG file. */
function rawProfile(name, note) {
	const digits = Buffer.from(note, 'latin1').toString('hex').replace(/.{1,72}/g, '$&\n');
	return chunk('zTXt', `Raw profile type ${name}\0\0${pack(`\n${name}\n${String(note.length).padStart(8)}\n${digits}`)}`);
}

module.exports = { SOURCE, be, pack, credentials, xmp, segment, jpeg, jpegWithCredentials, chunk, png, webp, box, avif, rawProfile };
