'use strict';

/**
 * What a picture file says about itself: made with AI, or changed with it.
 *
 * A mark is a statement of whoever wrote the file. The signature of Content Credentials is not checked, and a picture
 * without a mark can still be made with AI. The pixels are never decoded.
 *
 * Everything here works on files of strangers: each function reads its input once from start to end.
 */

const zlib = require('node:zlib');

/** The notes of one picture together: what is longer is cut off, in bytes. */
const LIMIT = 16 * 1024 * 1024;

/** No picture needs more XMP packets or more texts than this. */
const PACKETS = 100;
const TEXTS = 10000;

/** The texts of PNG files that can hold a mark. */
const NAMES = ['parameters', 'prompt', 'AIGC', 'comment'];

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const IPTC = 'http://iptc.org/std/Iptc4xmpExt/2008-02-29/';
const AIGC = 'http://www.tc260.org.cn/ns/AIGC/1.0/';

/**
 * The mark of a picture, or null when it carries none that can be read.
 *
 * @param {Uint8Array} bytes a JPEG, PNG, WebP, AVIF or HEIC file
 * @returns {{ status: 'generated' | 'altered', source: string } | null}
 */
function aiMark(bytes) {
	const notes = readNotes(bytes);
	const { texts } = notes;
	const comment = texts.get('comment') || '';
	const labels = [...property(notes.xmp, AIGC, 'AIGC'), texts.get('AIGC') || '', comment.includes('AIGC') ? comment : ''];

	return found('Content Credentials', fromSourceTypes(
		textsAfter(notes.c2pa, 'digitalSourceType').filter(link => link.includes('/digitalsourcetype/'))
	)) ||
		found('IPTC photo metadata', fromSourceTypes(property(notes.xmp, IPTC, 'DigitalSourceType'))) ||
		found('Stable Diffusion settings', fromSettings(texts.get('parameters') || '') || fromSettings(comment)) ||
		found('ComfyUI workflow', fromWorkflow(texts.get('prompt') || '')) ||
		found('AIGC label', labels.some(label => textsAfter(label, '"Label"', 1)[0] === '1') ? 'generated' : null);
}

function found(source, status) {
	return status && { status, source };
}

/**
 * The words of https://cv.iptc.org/newscodes/digitalsourcetype/, as links or on their own.
 * Content Credentials hold one for each step they record.
 */
function fromSourceTypes(sourceTypes) {
	let generated = false;
	let mixed = false;
	let other = false;
	for (const sourceType of sourceTypes) {
		switch (sourceType.replace(/\/+$/, '').split('/').pop()) {
			case 'trainedAlgorithmicMedia':
			case 'trainedAlgorithmicData':
				generated = true;
				break;
			case 'compositeWithTrainedAlgorithmicMedia':
			case 'compositeSynthetic':
				mixed = true;
				break;
			// These say what was done to a picture, not where it comes from.
			case 'algorithmicallyEnhanced':
			case 'humanEdits':
			case 'minorHumanEdits':
			case 'empty':
				break;
			default:
				other = true;
		}
	}
	if (mixed || (generated && other)) {
		return 'altered';
	}
	return generated ? 'generated' : null;
}

/** The settings line that Stable Diffusion programs write. */
function fromSettings(settings) {
	if (!settings.includes('Steps: ') || !settings.includes('Sampler: ')) {
		return null;
	}
	// Set when there was a picture to start from, and for the second pass over a large one.
	return settings.includes('Denoising strength: ') && !settings.includes('Hires ') ? 'altered' : 'generated';
}

/** ComfyUI keeps its steps: it made the picture itself only when one of them is a sampler. */
function fromWorkflow(steps) {
	const kinds = textsAfter(steps, '"class_type"').join(' ');
	if (!kinds.includes('Sampler')) {
		return null;
	}
	return kinds.includes('LoadImage') ? 'altered' : 'generated';
}

/** The text behind every `key`, in CBOR or in JSON, the two forms these marks are written in. */
function textsAfter(data, key, most = TEXTS) {
	const texts = [];
	const json = /"?\s*:\s*"([^"]*)"/y;
	for (let at = data.indexOf(key); at !== -1 && texts.length < most; at = data.indexOf(key, at)) {
		at += key.length;
		const head = data.charCodeAt(at);
		if (head >= 0x60 && head <= 0x77) {
			// CBOR writes the length of a text in front of it.
			texts.push(data.substr(at + 1, head - 0x60));
			at += 1 + head - 0x60;
		} else if (head === 0x78) {
			const length = data.charCodeAt(at + 1) || 0;
			texts.push(data.substr(at + 2, length));
			at += 2 + length;
		} else {
			json.lastIndex = at;
			const match = json.exec(data);
			if (match) {
				texts.push(match[1]);
				at += match[0].length;
			}
		}
	}
	return texts;
}

/** The values of an XMP property of the picture itself, not of the pictures it was made from. */
function property(packets, address, name) {
	const wanted = `${address} ${name}`;
	const values = [];
	for (const packet of packets.slice(0, PACKETS)) {
		// Each open element: its name with the address of its namespace, and the prefixes that are known inside it.
		const open = [];
		const ofPicture = () => open.length > 1 && open[open.length - 1].name === `${RDF} Description` && open[open.length - 2].name === `${RDF} RDF`;
		let inside = 0;
		const text = (words) => {
			if (inside && words.trim()) {
				values.push(plain(words).trim());
			}
		};

		for (let at = 0; at < packet.length && open.length < 100;) {
			const start = packet.indexOf('<', at);
			text(packet.slice(at, start === -1 ? packet.length : start));
			if (start === -1) {
				break;
			}
			const skip = [['<!--', '-->'], ['<![CDATA[', ']]>'], ['<?', '?>']].find(([sign]) => packet.startsWith(sign, start));
			if (skip) {
				const end = packet.indexOf(skip[1], start + skip[0].length);
				if (end === -1) {
					break;
				}
				if (skip[1] === ']]>') {
					text(packet.slice(start + 9, end).replaceAll('&', '&amp;'));
				}
				at = end + skip[1].length;
				continue;
			}
			// A document that brings its own rules is none that a photo program wrote.
			if (packet.startsWith('<!', start)) {
				break;
			}

			const end = endOfTag(packet, start);
			if (end === -1) {
				break;
			}
			at = end + 1;
			if (packet[start + 1] === '/') {
				open.pop();
				inside = inside && open.length >= inside ? inside : 0;
				continue;
			}

			const alone = packet[end - 1] === '/';
			const tag = packet.slice(start + 1, alone ? end - 1 : end);
			const title = tag.slice(0, Math.max(0, tag.search(/\s|$/)));
			const attributes = readAttributes(tag, title.length);
			let spaces = open.length ? open[open.length - 1].spaces : new Map();
			for (const [key, value] of attributes) {
				if (key === 'xmlns' || key.startsWith('xmlns:')) {
					spaces = new Map(spaces).set(key.slice(6), plain(value));
				}
			}
			const full = (short) => {
				const colon = short.indexOf(':');
				return `${spaces.get(colon === -1 ? '' : short.slice(0, colon)) || ''} ${short.slice(colon + 1)}`;
			};

			const element = { name: full(title), spaces };
			const isWanted = !inside && ofPicture() && element.name === wanted;
			open.push(element);
			for (const [key, value] of attributes) {
				if ((isWanted && full(key) === `${RDF} resource`) || (!isWanted && ofPicture() && full(key) === wanted)) {
					values.push(plain(value).trim());
				}
			}
			if (alone) {
				open.pop();
			} else if (isWanted) {
				inside = open.length;
			}
		}
	}
	return values.filter(Boolean);
}

/** Where a tag ends: the first `>` outside of quotes. */
function endOfTag(xml, start) {
	let quote = '';
	for (let at = start; at < xml.length; at++) {
		const sign = xml[at];
		if (quote) {
			quote = sign === quote ? '' : quote;
		} else if (sign === '"' || sign === "'") {
			quote = sign;
		} else if (sign === '>') {
			return at;
		}
	}
	return -1;
}

function readAttributes(tag, from) {
	const attributes = new Map();
	for (let at = from; ;) {
		const is = tag.indexOf('=', at);
		if (is === -1) {
			return attributes;
		}
		let first = is + 1;
		while (/\s/.test(tag[first] || '')) {
			first++;
		}
		const last = /["']/.test(tag[first] || '') ? tag.indexOf(tag[first], first + 1) : -1;
		if (last === -1) {
			return attributes;
		}
		attributes.set(tag.slice(at, is).trim(), tag.slice(first + 1, last));
		at = last + 1;
	}
}

const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Text without the escapes of XML. */
function plain(xml) {
	return xml.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,4});/gi, (whole, name) => {
		if (name[0] !== '#') {
			return SIGNS[name] || whole;
		}
		const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
		return code <= 0x10FFFF ? String.fromCodePoint(code) : whole;
	});
}

/** The notes inside a picture that can say where it comes from. */
function readNotes(bytes) {
	const notes = {
		/** The boxes of Content Credentials, a record in the C2PA format. */
		c2pa: '',
		/** XMP packets. */
		xmp: [],
		/** The text notes of PNG files, and the comment field of EXIF as `comment`. */
		texts: new Map(),
		/** The bytes that may still be kept. */
		room: LIMIT,
	};
	const head = text(bytes, 0, 12);
	if (head.startsWith('\xFF\xD8\xFF')) {
		readJpeg(bytes, notes);
	} else if (head.startsWith('\x89PNG\r\n\x1A\n')) {
		readPng(bytes, notes);
	} else if (head.startsWith('RIFF') && head.endsWith('WEBP')) {
		readWebp(bytes, notes);
	} else if (head.slice(4, 8) === 'ftyp') {
		readAvif(bytes, notes);
	}
	return notes;
}

/** Bytes as a string with one character for each byte. */
function text(bytes, start, length = LIMIT) {
	const end = Math.min(bytes.length, start + Math.min(Math.max(length, 0), LIMIT));
	let all = '';
	for (let at = start; at < end; at += 8192) {
		all += String.fromCharCode.apply(null, bytes.subarray(at, Math.min(end, at + 8192)));
	}
	return all;
}

/** The part of a note there is still room for. */
function keep(notes, note) {
	const kept = note.slice(0, notes.room);
	notes.room -= kept.length;
	return kept;
}

function number(string, start = 0) {
	const byte = at => string.charCodeAt(start + at) || 0;
	return (byte(0) * 0x1000000) + (byte(1) << 16) + (byte(2) << 8) + byte(3);
}

function inOrder(pieces) {
	return [...pieces].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, piece]) => piece).join('');
}

function readJpeg(bytes, notes) {
	const longXmp = new Map();
	const boxes = new Map();
	for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xFF;) {
		const marker = bytes[at + 1];
		if (marker === 0xFF) {
			at++;
			continue;
		}
		// The pixels begin, or the picture ends: no notes after this.
		if (marker === 0xDA || marker === 0xD9) {
			break;
		}
		const length = (bytes[at + 2] << 8) | bytes[at + 3];
		if (marker === 0xE1) {
			const note = text(bytes, at + 4, length - 2);
			if (note.startsWith('http://ns.adobe.com/xap/1.0/\0')) {
				notes.xmp.push(keep(notes, note.slice(29)));
			} else if (note.startsWith('http://ns.adobe.com/xmp/extension/\0')) {
				// A checksum, the full length and the place of this piece go ahead of it.
				longXmp.set(number(note, 71), keep(notes, note.slice(75)));
			} else if (note.startsWith('Exif\0')) {
				readExif(note, notes);
			}
		} else if (marker === 0xEB) {
			const note = text(bytes, at + 4, length - 2);
			if (note.startsWith('JP')) {
				// A long box is cut into numbered pieces, and each repeats the head of the box.
				boxes.set(note.slice(2, 8), keep(notes, note.slice(number(note, 4) > 1 ? 16 : 8)));
			}
		}
		at += 2 + Math.max(length, 2);
	}
	notes.c2pa = inOrder(boxes);
	if (longXmp.size) {
		notes.xmp.push(inOrder(longXmp));
	}
}

function readPng(bytes, notes) {
	for (let at = 8; at + 8 <= bytes.length;) {
		const head = text(bytes, at, 8);
		const length = number(head);
		const kind = head.slice(4);
		if (kind === 'caBX') {
			notes.c2pa += keep(notes, text(bytes, at + 8, length));
		} else if (kind === 'eXIf') {
			readExif(text(bytes, at + 8, length), notes);
		} else if (kind === 'iTXt' || kind === 'tEXt' || kind === 'zTXt') {
			readPngText(kind, text(bytes, at + 8, length), notes);
		} else if (kind === 'IEND') {
			break;
		}
		at += 12 + length;
	}
}

/** Cuts at the first zero byte. */
function cut(string) {
	const at = string.indexOf('\0');
	return at === -1 ? [string, ''] : [string.slice(0, at), string.slice(at + 1)];
}

function readPngText(kind, note, notes) {
	let [name, words] = cut(note);
	const isXmp = name === 'XML:com.adobe.xmp';
	const isProfile = name.startsWith('Raw profile type ');
	if (!isXmp && !isProfile && !NAMES.includes(name)) {
		return;
	}
	let packed = kind === 'zTXt';
	if (kind === 'iTXt') {
		packed = words[0] === '\x01';
		// The way it is packed, the language, and the name in that language.
		words = cut(cut(words.slice(2))[1])[1];
	} else if (packed) {
		words = words.slice(1);
	}
	if (packed) {
		words = unpack(words, notes);
	}
	words = keep(notes, words);

	if (isXmp) {
		notes.xmp.push(words);
	} else if (isProfile) {
		// ImageMagick writes a note as text: its name, its length and its bytes in hexadecimal digits.
		const digits = words.trimStart().split('\n').slice(2).join('').replace(/\s+/g, '');
		const raw = Buffer.from(digits, 'hex').toString('latin1');
		if (name.endsWith('xmp')) {
			notes.xmp.push(raw);
		} else {
			readExif(raw, notes);
		}
	} else {
		notes.texts.set(name, words);
	}
}

/** A small file can unpack to a very large one: then there is nothing to read. */
function unpack(words, notes) {
	try {
		return zlib.inflateSync(Buffer.from(words, 'latin1'), { maxOutputLength: Math.max(notes.room, 1) }).toString('latin1');
	} catch {
		// The work was done all the same, so a thousand of these must not get the full room each.
		notes.room = Math.floor(notes.room / 2);
		return '';
	}
}

function readWebp(bytes, notes) {
	for (let at = 12; at + 8 <= bytes.length;) {
		const kind = text(bytes, at, 4);
		const length = bytes[at + 4] + (bytes[at + 5] << 8) + (bytes[at + 6] << 16) + (bytes[at + 7] * 0x1000000);
		if (kind === 'XMP ') {
			notes.xmp.push(keep(notes, text(bytes, at + 8, length)));
		} else if (kind === 'C2PA') {
			notes.c2pa += keep(notes, text(bytes, at + 8, length));
		} else if (kind === 'EXIF') {
			readExif(text(bytes, at + 8, length), notes);
		}
		at += 8 + length + (length % 2);
	}
}

function readAvif(bytes, notes) {
	for (let at = 0; at + 8 <= bytes.length;) {
		const head = text(bytes, at, 24);
		let length = number(head);
		if (length === 1) {
			length = (number(head, 8) * 0x100000000) + number(head, 12);
		}
		if (head.slice(4) === 'uuid\xD8\xFE\xC3\xD6\x1B\x0E\x48\x3C\x92\x97\x58\x28\x87\x7E\xC4\x81') {
			notes.c2pa += keep(notes, text(bytes, at + 24, length ? length - 24 : LIMIT));
		}
		// The last box may leave its length open.
		if (length < 8) {
			break;
		}
		at += length;
	}

	// XMP is stored as plain text, wherever the index of the file puts it.
	const all = text(bytes, 0);
	for (let start = all.indexOf('<x:xmpmeta'); start !== -1 && notes.xmp.length < PACKETS;) {
		const end = all.indexOf('</x:xmpmeta>', start);
		if (end === -1) {
			break;
		}
		notes.xmp.push(keep(notes, all.slice(start, end + 12)));
		start = all.indexOf('<x:xmpmeta', end);
	}
}

/** The comment field, where Stable Diffusion programs keep their settings. */
function readExif(note, notes) {
	let at = note.indexOf('UNICODE\0');
	if (at !== -1) {
		const comment = Buffer.from(note.slice(at + 8), 'latin1');
		const whole = comment.subarray(0, comment.length - (comment.length % 2));
		notes.texts.set('comment', (whole[0] === 0 ? whole.swap16() : whole).toString('utf16le'));
		return;
	}
	at = note.indexOf('ASCII\0\0\0');
	if (at !== -1) {
		notes.texts.set('comment', note.slice(at + 8));
		return;
	}
	at = note.indexOf('{"AIGC"');
	if (at !== -1) {
		notes.texts.set('comment', note.slice(at));
	}
}

module.exports = aiMark;
