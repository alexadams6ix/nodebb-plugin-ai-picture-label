# AI Picture Label for NodeBB

Many programs that make pictures with AI write that into the file. This plugin reads the mark when somebody uploads a
picture to your forum and writes a line under it: "Made with AI" or "Changed with AI".

![Two pictures in a topic. Under the first stands "Made with AI", under the second "Changed with AI".](https://raw.githubusercontent.com/alexadams6ix/nodebb-plugin-ai-picture-label/main/docs/topic.jpg)

NodeBB removes all notes from uploaded pictures, which is good for privacy: a phone writes down where a photo was taken.
The AI mark goes with them. The plugin looks at the file a moment earlier, while the mark is still there.

It needs no key and no outside service. Nothing leaves your server.

## Install

In the admin panel, open Plugins > Install Plugins, look for `ai-picture-label`, then install and activate it. Or on the
server:

```bash
npm install nodebb-plugin-ai-picture-label
./nodebb activate nodebb-plugin-ai-picture-label
./nodebb build && ./nodebb restart
```

It works with NodeBB 3.12 and 4. From then on it looks at every picture that comes in, for posts and for chats.

## What it reads

| Mark | Who writes it |
|---|---|
| Content Credentials (C2PA) | OpenAI, Google, Seedream, FLUX, Ideogram, Recraft and others |
| IPTC photo metadata, "digital source type" | Meta, imagera.ai and others who follow the photo metadata standard |
| Settings of Stable Diffusion programs, ComfyUI workflows | The programs people run on their own computer |
| The AIGC label of the Chinese standard GB 45438-2025 | Qwen and others in China |

It reads JPEG, PNG, WebP and AVIF. Hold the mouse over the line to see which mark it was.

## Settings

Plugins > AI Picture Label lets you write your own words for the two lines. A switch turns the line off for pictures that
were only changed with AI, for example a photo with a new background. Without your own words, the line is in the default
language of your forum: English, German, French, Spanish, Italian, Dutch or Brazilian Portuguese.

## What it cannot do

- A picture without a mark gets no line, and it can still be made with AI. Screenshots carry no mark, and many websites
  and messengers remove it.
- The plugin believes the file. It does not check the signature of Content Credentials.
- Pictures that were on your forum before the plugin have lost their mark already.
- It works with NodeBB's own storage. When another plugin sends uploads to S3, Imgur or a similar place, there is no line
  yet.
- It does not settle a legal duty. The European Union's rules on deepfakes, for example, apply to the people who make and
  publish them, with or without this line.

## Develop

```bash
node --test
```

Each push also installs the plugin in real forums (NodeBB 3.12, 4.0 and 4.17), uploads five pictures and looks at the
result in a browser. See `tests/in-nodebb.mjs`.

`lib/ai-mark.js` works without NodeBB: give it the bytes of a picture and it returns
`{ status: 'generated', source: 'Content Credentials' }` or `null`.

Made by the [imagera.ai](https://imagera.ai/) team. The same reader exists for
[Grav](https://github.com/alexadams6ix/grav-plugin-ai-mark-reader), [Omeka S](https://github.com/alexadams6ix/omeka-s-module-DigitalSourceType),
[DuckDB](https://github.com/alexadams6ix/duckdb-image-metadata) and [PostgreSQL](https://github.com/alexadams6ix/pg-image-metadata).
The code was written with AI assistance (Claude Code). MIT licence.
