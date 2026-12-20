// 每段演出沿用当前 3D 场景。台词和声音按秒记录，跳过时不重放错过的声音。
type Script = {
  duration: number
  lines: [number, string, string][]
  beats: [number, string][]
}
export const reels = {
  bridge: {
    duration: 7.35,
    lines: [
      [0, '断云桥　·　卯时', '守钟人留下的告示说，两声撤，三声归。'],
      [3.5, '剑客', '爹，渡口的人等了一夜。第三声钟，怎么还不响？'],
    ],
    beats: [
      [0.2, 'distant'],
      [1.9, 'distant'],
      [4.75, 'rumble'],
    ],
  },
  water: {
    duration: 5.6,
    lines: [
      [0, '沉钟水院', '水面先震了一下。'],
      [2.04, '剑客', '钟在它背上……每走一步，赤绳都在收紧。'],
    ],
    beats: [
      [0.03, 'water'],
      [1.12, 'rumble'],
      [2.6, 'distant'],
      [4.1, 'splash'],
    ],
  },
  forge: {
    duration: 3.35,
    lines: [[0, '执炉将', '铸剑之人，先听刃声。']],
    beats: [
      [0.15, 'gears'],
      [1.51, 'forge'],
      [2.01, 'forge'],
    ],
  },
  mount: {
    duration: 5.45,
    lines: [
      [0, '旧剑镡', '机关人摊开手掌，掌心里是半枚银杏。'],
      [2.35, '剑客', '和我剑上缺的那半枚，严丝合缝。'],
    ],
    beats: [
      [0.15, 'gears'],
      [2.4, 'reward'],
      [3.14, 'ready'],
    ],
  },
  shelter: {
    duration: 6.55,
    lines: [
      [0, '望钟城墙', '车里还有人！'],
      [2.28, '剑客', '它一直在挡着城门。'],
      [4.15, '剑客', '困住它的是镇妖索。我要解开它。'],
    ],
    beats: [
      [0.1, 'rumble'],
      [1.65, 'quake'],
      [2.02, 'growl'],
      [3.21, 'distant'],
      [5.1, 'snap'],
    ],
  },
  guardian: {
    duration: 6.48,
    lines: [
      [0, '鸣钟台', '昨夜地动，钟梁折了。'],
      [2.68, '剑客', '你替他们托了一夜。现在，换我来。'],
    ],
    beats: [
      [0.12, 'distant'],
      [1.78, 'growl'],
      [4.56, 'wave'],
    ],
  },
  release: {
    duration: 4.55,
    lines: [
      [0, '', ''],
      [1.35, '剑客', '没事了。你也可以回家了。'],
    ],
    beats: [
      [0.1, 'swing'],
      [0.62, 'snap'],
      [1.2, 'quake'],
      [2.9, 'breath'],
    ],
  },
  lift: {
    duration: 3.9,
    lines: [[0, '归钟楼', '断绳旁，多了一条新绳。']],
    beats: [
      [0.02, 'gears'],
      [1.42, 'gears'],
      [2.69, 'forge'],
    ],
  },
  home: {
    duration: 7.35,
    lines: [
      [0, '第三声。', ''],
      [3.2, '', ''],
      [5.6, '', '对岸传来了一声船笛。'],
    ],
    beats: [
      [0.45, 'home'],
      [5.33, 'whistle'],
    ],
  },
  tea: {
    duration: 4.35,
    lines: [
      [0, '旧友过招', '剑客在茶案前搁下两个碗。'],
      [2.1, '剑客', '师父，今天是我赢了。'],
    ],
    beats: [
      [0.63, 'teacup'],
      [1.84, 'teacup'],
    ],
  },
  return: {
    duration: 4.6,
    lines: [
      [0, '渡口的孩子', '它还会咬人吗？'],
      [1.83, '', '守兽低下头，替纸船挡住风。'],
    ],
    beats: [
      [0.28, 'water'],
      [1.7, 'breath'],
    ],
  },
  end: {
    duration: 6.84,
    lines: [
      [0, '断云桥　·　辰时', '第三声响，大家就可以回家了。'],
      [3.44, '云 阙　·　回 锋', '空　楼　闻　钟'],
    ],
    beats: [
      [0.13, 'whistle'],
      [3.28, 'distant'],
    ],
  },
} satisfies Record<string, Script>
export type Reel = keyof typeof reels
export class Playback {
  age = 0
  get u() {
    return Math.min(1, this.age / reels[this.id].duration)
  }
  get caption() {
    const lines = reels[this.id].lines
    return lines.filter((n) => this.age >= n[0]).at(-1)!
  }
  constructor(
    public id: Reel,
    public done: () => void
  ) {}
  advance(dt: number, play: (tag: string) => void) {
    const before = this.age
    this.age += dt
    for (const [t, k] of reels[this.id].beats) if (before < t && this.age >= t) play(k)
  }
}
