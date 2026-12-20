const esbuild = require('esbuild')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { pack } = require('./pack-model.cjs')
process.chdir(__dirname)
const args = process.argv.slice(2),
  dev = args.includes('--test'),
  web = args.includes('--web')
const dest = args.find((s) => !s.startsWith('--'))
const read = (name) => fs.readFileSync(name, 'utf8')
const credits =
  read('node_modules/three/LICENSE') +
  '\nThe data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.' +
  '\nBVH conversion by Bruce Hahne. Source https://github.com/una-dinosauria/cmu-mocap\n'
const source = read('index.html').replace(
  '</body>',
  () => '<template id="third-party">' + credits + '</template></body>'
)

// 仅网站版进行传输格式转换。离线单文件保留原始 JPEG、PNG 和 WAV。
function transcode(file, audio = false) {
  // 固定 Ogg 的逻辑流序号，避免相同的音效在每次打包后改变资源名和入口文件哈希。
  const format = audio
    ? ['-c:a', 'libvorbis', '-q:a', '8', '-flags:a', '+bitexact', '-fflags', '+bitexact', '-f', 'ogg']
    : ['-c:v', 'libwebp', '-pix_fmt', 'yuv420p', '-compression_level', '6', '-quality', '88', '-f', 'webp']
  return execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-i', file, ...format, 'pipe:1'], {
    windowsHide: true,
    maxBuffer: 16 * 1024 * 1024,
  })
}
const packed = pack(fs.readFileSync('hero.glb'))
const resources = {
  name: 'chapter-assets',
  setup(ctx) {
    if (!web) {
      ctx.onLoad({ filter: /hero\.glb$/ }, () => ({ contents: packed, loader: 'binary' }))
      return
    }
    ctx.onResolve({ filter: /\.(jpg|glb|wav)$/ }, (args) => {
      const file = path.resolve(args.resolveDir, args.path)
      const suffix = file.endsWith('.glb') ? '.bin' : file.endsWith('.wav') ? '.ogg' : '.webp'
      return { path: path.basename(file, path.extname(file)) + suffix, namespace: 'release', pluginData: file }
    })
    ctx.onLoad({ filter: /.*/, namespace: 'release' }, (args) => ({
      contents: args.path.endsWith('.bin') ? packed : transcode(args.pluginData, args.path.endsWith('.ogg')),
      loader: 'file',
    }))
  },
}
async function build() {
  if (dev && web) throw Error('网站版不允许调试入口')
  const outdir = path.resolve((web && dest) || '../site')
  const bundle = await esbuild.build({
    entryPoints: ['main.ts'],
    bundle: true,
    write: false,
    outdir,
    format: 'iife',
    target: 'es2021',
    charset: 'utf8',
    minify: !dev,
    legalComments: 'inline',
    define: { TEST_BUILD: String(dev) },
    loader: { '.glb': 'binary', '.wav': 'binary', '.jpg': 'dataurl', '.png': 'dataurl' },
    plugins: [resources],
    entryNames: 'game-[hash]',
    assetNames: '[name]-[hash]',
  })
  const script = bundle.outputFiles.find((f) => f.path.endsWith('.js'))
  if (!web) {
    const css = read('game.css').replace(
      '__ART__',
      () => 'data:image/png;base64,' + fs.readFileSync('cover.png').toString('base64')
    )
    const js = script.text.replace(/<\/script/gi, '<\\/script')
    const html = source.replace('__STYLE__', () => css).replace('__JS__', () => js)
    const file = dev ? '../trial.html' : dest || '云阙回锋-空楼闻钟.html'
    fs.writeFileSync(file, html)
    console.log(path.resolve(file), fs.statSync(file).size)
    return
  }
  const sky = bundle.outputFiles.find((f) => path.basename(f.path).startsWith('sky-'))
  const cover = transcode('cover.png')
  const links =
    '<link rel="icon" href="data:,">' +
    '<link rel="preload" as="image" href="./' +
    path.basename(sky.path) +
    '" crossorigin>' +
    '<link rel="preload" as="script" fetchpriority="high" href="./' +
    path.basename(script.path) +
    '">'
  const css = read('game.css').replace('__ART__', './cover.webp')
  const html = source
    .replace('<style>', links + '<style>')
    .replace('__STYLE__', () => css)
    .replace(
      '<script>__JS__</script>',
      () =>
        '<script src="./' +
        path.basename(script.path) +
        '"></script>' +
        '<script>if(location.protocol==="file:"){const panel=document.getElementById("error");panel.hidden=false;panel.textContent="这是网站部署版，请通过 HTTP 或 HTTPS 访问。\\n本机游玩请打开配套的《云阙回锋-空楼闻钟.html》。"}</script>'
    )
  fs.mkdirSync(outdir, { recursive: true })
  for (const f of bundle.outputFiles) fs.writeFileSync(f.path, f.contents)
  fs.writeFileSync(path.join(outdir, 'cover.webp'), cover)
  fs.writeFileSync(path.join(outdir, 'index.html'), html)
  const bytes =
    cover.length + Buffer.byteLength(html) + bundle.outputFiles.reduce((n, f) => n + f.contents.length, 0)
  console.log('静态站点', outdir, bundle.outputFiles.length + 2, '个文件', bytes, '字节')
}
build().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
