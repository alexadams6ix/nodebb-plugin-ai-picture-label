'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const aiMark = require('../lib/ai-mark');
const { SOURCE, be, pack, credentials, xmp, segment, jpeg, jpegWithCredentials, chunk, png, webp, box, avif, rawProfile } = require('./pictures');

const SETTINGS = 'a red fox\nNegative prompt: blur\nSteps: 20, Sampler: Euler a, CFG scale: 7, Seed: 1';
const ADOBE = 'http://ns.adobe.com/xap/1.0/\0';
const C2PA_BOX = '\xD8\xFE\xC3\xD6\x1B\x0E\x48\x3C\x92\x97\x58\x28\x87\x7E\xC4\x81';

const bytes = picture => Uint8Array.from(Buffer.from(picture, 'latin1'));
function read(picture) {
	const mark = aiMark(bytes(picture));
	return mark && `${mark.status}, ${mark.source}`;
}

const made = credentials('trainedAlgorithmicMedia');
const note = xmp(`Iptc4xmpExt:DigitalSourceType="${SOURCE}trainedAlgorithmicMedia"`);
const longer = `http://ns.adobe.com/xmp/extension/\0${'A'.repeat(32)}${be(note.length)}`;
const exif = comment => `Exif\0\0MM\0*${comment}`;
const little = `UNICODE\0${Buffer.from(SETTINGS, 'utf16le').toString('latin1')}`;
const big = `UNICODE\0${Buffer.from(SETTINGS, 'utf16le').swap16().toString('latin1')}`;

const PICTURES = {
	'JPEG, Content Credentials': [jpegWithCredentials(made, 60000), 'generated, Content Credentials'],
	'JPEG, Content Credentials in many pieces': [jpegWithCredentials(made, 7), 'generated, Content Credentials'],
	'JPEG, IPTC': [jpeg(segment(0xE1, ADOBE + note)), 'generated, IPTC photo metadata'],
	'JPEG, IPTC in the second packet, pieces out of order': [jpeg(
		segment(0xE1, ADOBE + xmp()),
		segment(0xE1, longer + be(100) + note.slice(100)),
		segment(0xE1, longer + be(0) + note.slice(0, 100))
	), 'generated, IPTC photo metadata'],
	'JPEG, settings as UTF-16BE': [jpeg(segment(0xE1, exif(big))), 'generated, Stable Diffusion settings'],
	'JPEG, settings as UTF-16LE': [jpeg(segment(0xE1, exif(little))), 'generated, Stable Diffusion settings'],
	'JPEG, settings as ASCII': [jpeg(segment(0xE1, exif(`ASCII\0\0\0${SETTINGS}`))), 'generated, Stable Diffusion settings'],
	'JPEG, label without a name for its letters': [jpeg(segment(0xE1, exif('{"AIGC":{"Label":"1"}}'))), 'generated, AIGC label'],
	'PNG, Content Credentials': [png(chunk('caBX', made)), 'generated, Content Credentials'],
	'PNG, IPTC': [png(chunk('iTXt', `XML:com.adobe.xmp\0\0\0\0\0${note}`)), 'generated, IPTC photo metadata'],
	'PNG, IPTC, packed': [png(chunk('iTXt', `XML:com.adobe.xmp\0\x01\0en\0Notiz\0${pack(note)}`)), 'generated, IPTC photo metadata'],
	'PNG, IPTC, written by ImageMagick': [png(rawProfile('xmp', note)), 'generated, IPTC photo metadata'],
	'PNG, settings, written by ImageMagick': [png(rawProfile('exif', exif(big))), 'generated, Stable Diffusion settings'],
	'PNG, settings': [png(chunk('tEXt', `parameters\0${SETTINGS}`)), 'generated, Stable Diffusion settings'],
	'PNG, settings, packed': [png(chunk('zTXt', `parameters\0\0${pack(SETTINGS)}`)), 'generated, Stable Diffusion settings'],
	'PNG, settings in EXIF': [png(chunk('eXIf', `MM\0*${big}`)), 'generated, Stable Diffusion settings'],
	'PNG, label': [png(chunk('tEXt', 'AIGC\0{"Label": "1"}')), 'generated, AIGC label'],
	'WebP, Content Credentials': [webp('C2PA', made), 'generated, Content Credentials'],
	'WebP, IPTC': [webp('XMP ', note), 'generated, IPTC photo metadata'],
	'WebP, settings': [webp('EXIF', `MM\0*${big}`), 'generated, Stable Diffusion settings'],
	'AVIF, Content Credentials': [avif(box('uuid', `${C2PA_BOX}\0\0\0\0manifest\0${'\0'.repeat(8)}${made}`)), 'generated, Content Credentials'],
	'AVIF, IPTC': [avif(box('mdat', `one item${note} another`)), 'generated, IPTC photo metadata'],
	'nothing said': [jpeg(segment(0xE1, ADOBE + xmp())), null],
	'not a picture': ['Steps: 20, Sampler: Euler a', null],
	empty: ['', null],
};

for (const [name, [picture, expected]] of Object.entries(PICTURES)) {
	test(`finds the mark: ${name}`, () => {
		assert.equal(read(picture), expected);
		for (let end = 0; end < picture.length; end++) {
			assert.ok([null, expected].includes(read(picture.slice(0, end))), `cut off after ${end} bytes`);
		}
	});
}

for (const [sourceTypes, status] of [
	[['trainedAlgorithmicMedia'], 'generated'],
	[['trainedAlgorithmicMedia', 'humanEdits'], 'generated'],
	[['compositeWithTrainedAlgorithmicMedia'], 'altered'],
	[['compositeSynthetic'], 'altered'],
	[['digitalCapture', 'trainedAlgorithmicMedia'], 'altered'],
	[['digitalCapture'], null],
	[['algorithmicMedia'], null],
	[['algorithmicallyEnhanced'], null],
]) {
	test(`tells made from changed: ${sourceTypes.join(', ')}`, () => {
		const expected = status && `${status}, Content Credentials`;
		assert.equal(read(png(chunk('caBX', credentials(...sourceTypes)))), expected);
		const json = sourceTypes.map(word => `{"digitalSourceType" : "${SOURCE}${word}"}`).join(',');
		assert.equal(read(png(chunk('caBX', json))), expected, 'in JSON');
	});
}

const link = `${SOURCE}compositeWithTrainedAlgorithmicMedia`;
const NAME = 'Iptc4xmpExt:DigitalSourceType';
for (const [form, attributes, properties, expected] of [
	['attribute', `${NAME}='${link}'`, '', 'altered, IPTC photo metadata'],
	['element', '', `<${NAME}>\n  ${link}\n</${NAME}>`, 'altered, IPTC photo metadata'],
	['element between others', '', `<x:a><x:b/></x:a><!-- <${NAME}> --><${NAME} >${link}</${NAME} ><x:c>1</x:c>`, 'altered, IPTC photo metadata'],
	['link', '', `<${NAME} rdf:resource='${link}'/>`, 'altered, IPTC photo metadata'],
	['list', '', `<${NAME}><rdf:Bag><rdf:li>${link}</rdf:li></rdf:Bag></${NAME}>`, 'altered, IPTC photo metadata'],
	['one word', `${NAME}='trainedAlgorithmicMedia'`, '', 'generated, IPTC photo metadata'],
	['another prefix', `xmlns:p='http://iptc.org/std/Iptc4xmpExt/2008-02-29/' p:DigitalSourceType='${link}'`, '', 'altered, IPTC photo metadata'],
	['a word of somebody else', `xmlns:Iptc4xmpExt='http://example.com/' ${NAME}='${link}'`, '', null],
	['of a picture that this one was made from', '', `<Iptc4xmpExt:From rdf:parseType='Resource'><rdf:Description ${NAME}='${link}'/></Iptc4xmpExt:From>`, null],
	['Chinese label', 'TC260:AIGC="{&quot;Label&quot;:&quot;1&quot;}"', '', 'generated, AIGC label'],
	['Chinese label, a guess', 'TC260:AIGC="{&quot;Label&quot;:&quot;2&quot;}"', '', null],
]) {
	test(`reads every form of XMP: ${form}`, () => {
		const packet = form === 'a word of somebody else' ?
			xmp(attributes).replace(' xmlns:Iptc4xmpExt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/"', '') : xmp(attributes, properties);
		assert.equal(read(webp('XMP ', packet)), expected);
	});
}

test('refuses XMP that defines its own words', () => {
	assert.equal(read(webp('XMP ', `<!DOCTYPE x [<!ENTITY a "trainedAlgorithmicMedia">]>${xmp(`${NAME}='&a;'`)}`)), null);
});

const step = kind => `"1": {"inputs": {}, "class_type": "${kind}"}, `;
for (const [name, key, words, expected] of [
	['second pass over a large picture', 'parameters', `${SETTINGS}, Denoising strength: 0.4, Hires upscale: 2`, 'generated, Stable Diffusion settings'],
	['from another picture', 'parameters', `${SETTINGS}, Denoising strength: 0.4`, 'altered, Stable Diffusion settings'],
	['other steps', 'parameters', 'Steps: wash, dry, fold', null],
	['ComfyUI', 'prompt', step('KSampler'), 'generated, ComfyUI workflow'],
	['ComfyUI, from another picture', 'prompt', step('LoadImage') + step('SamplerCustomAdvanced'), 'altered, ComfyUI workflow'],
	['ComfyUI, only made smaller', 'prompt', step('LoadImage') + step('ImageScale'), null],
]) {
	test(`reads the notes of programs: ${name}`, () => {
		assert.equal(read(png(chunk('tEXt', `${key}\0${words}`))), expected);
	});
}

test('files made to keep a server busy are read quickly', () => {
	const M = 4_000_000;
	const files = {
		'a million open elements': webp('XMP ', '<a>'.repeat(M / 3)),
		'elements inside the picture': webp('XMP ', xmp('', '<a>'.repeat(M / 3))),
		'one endless tag': webp('XMP ', `<a ${'b'.repeat(M)}`),
		'many signs of equality': webp('XMP ', `<a ${'='.repeat(M)}>`),
		'spaces after a sign of equality': webp('XMP ', `<a b=${' '.repeat(M)}>`),
		'open comments': webp('XMP ', '<!--'.repeat(M / 4)),
		'escapes without an end': webp('XMP ', xmp(`${NAME}="${'&#x'.repeat(M / 3)}"`)),
		'the key again and again': png(chunk('caBX', 'digitalSourceType'.repeat(M / 17))),
		'the key and spaces': png(chunk('caBX', `digitalSourceType${' '.repeat(M)}`)),
		'packets that never end': avif(box('mdat', '<x:xmpmeta'.repeat(M / 10))),
		'markers without end': `\xFF\xD8${'\xFF'.repeat(M)}`,
		'four million empty notes': png(chunk('tEXt', '').repeat(M / 12)),
		'ten packets that unpack to 160 MB': png(chunk('zTXt', `XML:com.adobe.xmp\0\0${pack(' '.repeat(16_000_000))}`).repeat(10)),
		'a million labels': png(chunk('zTXt', `AIGC\0\0${pack('"Label"\x78\xFF'.repeat(1_000_000))}`)),
		'a million source types': png(chunk('caBX', 'digitalSourceType\x78\xFF'.repeat(800_000))),
		'a thousand notes that are one byte too long': png(chunk('zTXt', `parameters\0\0${pack(' '.repeat(16 * 1024 * 1024 + 1))}`).repeat(1000)),
		'a note that unpacks to 200 MB': png(chunk('zTXt', `prompt\0\0${pack('\0'.repeat(200_000_000))}`)),
	};
	for (const [name, file] of Object.entries(files)) {
		const data = bytes(file);
		const start = process.hrtime.bigint();
		assert.equal(aiMark(data), null, name);
		const ms = Number(process.hrtime.bigint() - start) / 1e6;
		assert.ok(ms < 1500, `${name}: ${ms.toFixed(0)} ms`);
	}
});
