// 各套测试隔离运行。编译结果只放在临时目录，避免覆盖工程文件。
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const esbuild = require('esbuild')
process.chdir(__dirname)
const suites = [
  'mechanics',
  'check',
  'stride',
  'motion-qa',
  'motion-between',
  'motion-transitions',
  'motion-turns',
  'motion-weight',
  'wardrobe',
  'collar',
]
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yunque-'))
try {
  for (const name of process.argv.length > 2 ? process.argv.slice(2) : suites) {
    if (!suites.includes(name)) throw Error('未知测试 ' + name)
    const outfile = path.join(dir, name + '.cjs')
    esbuild.buildSync({
      entryPoints: [name + '.ts'],
      platform: 'node',
      bundle: true,
      loader: { '.glb': 'binary' },
      outfile,
      banner: {
        js: `global.self=global
global.createImageBitmap=async()=>({width:1,height:1,close(){}})
global.ProgressEvent=class{constructor(type,init){this.type=type;Object.assign(this,init)}}
`,
      },
    })
    const result = spawnSync(process.execPath, [outfile], { stdio: 'inherit', windowsHide: true })
    if (result.error) throw result.error
    if (result.status !== 0) throw Error(name + ' 测试失败')
    fs.unlinkSync(outfile)
    console.log('PASS', name)
  }
} finally {
  for (const name of suites) {
    const file = path.join(dir, name + '.cjs')
    if (fs.existsSync(file)) fs.unlinkSync(file)
  }
  fs.rmdirSync(dir)
}
