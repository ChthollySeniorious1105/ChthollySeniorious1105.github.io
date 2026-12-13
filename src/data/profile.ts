export interface ProfileFact {
  label: string;
  value: string;
}

export interface ProfileProject {
  name: string;
  href: string;
  tag: string;
  summary: string;
}

export interface ProfileLink {
  label: string;
  href: string;
  note?: string;
  external?: boolean;
  reload?: boolean;
}

export interface SiteProfile {
  displayName: string;
  handle: string;
  /** Optional local avatar path under /public, e.g. '/images/avatar.jpg'. Leave empty to render the monogram emblem. */
  avatar?: string;
  eyebrow: string;
  /** Short intro shown in the homepage left rail. */
  tagline: string;
  /** Quiet current status line shown in the homepage rail (leave empty to hide). */
  status?: string;
  /** Key-value facts shown on the Welcome page (empty array hides the block). */
  facts: ProfileFact[];
  /** Featured projects shown in both the homepage rail and the Welcome page. */
  projects: ProfileProject[];
  /** External & site links shown in the homepage rail and Welcome page. */
  links: ProfileLink[];
}

export const PROFILE: SiteProfile = {
  displayName: '珂朵莉',
  handle: '@ChthollySeniorious1105',
  avatar: '',
  eyebrow: '欢迎',
  tagline:
    '单卡 32 GB 炼丹撞墙后，靠近二十万行 Rust 在自家阳台搭发射台的倒霉碳基生物。昼伏夜出，这里存点随笔、毒电波游评和工程翻车录。',
  status: 'UTC+8 · 凌晨三点高发',
  facts: [
    { label: '常用称呼', value: '珂朵莉 / 珂朵莉酱捏' },
    { label: 'GitHub ID', value: 'ChthollySeniorious1105' },
    { label: '主要折腾', value: 'Rust、体素编译、AI 代理工作流、毒电波视觉小说' },
    { label: 'QQ 群', value: '451249033' },
    { label: '活动时区', value: '肉体 UTC+8，作息常驻伦敦' },
  ],
  projects: [
    {
      name: 'Ouranix',
      href: 'https://github.com/ChthollySeniorious1105/ouranix',
      tag: 'Rust · AGPL-3.0',
      summary: '本地 Rust 体素引擎与 51 工具 MCP 工作台，给 AI 造方块焊死物理审计、双盲验收与安全回写。',
    },
    {
      name: 'Aurora',
      href: 'https://github.com/ChthollySeniorious1105/Aurora',
      tag: 'Dart · Apache-2.0',
      summary: '自托管免安装纯网页多人小游戏平台，单端口承载 Flutter Web 大厅、端到端加密联机与 425 款麻将/牌类/棋类/桌游/派对游戏。',
    },
    {
      name: 'MCVoxelAI',
      href: 'https://github.com/ChthollySeniorious1105/MCVoxelAI',
      tag: 'Python · MIT',
      summary: '单卡 32 GB 四代 3D 体素扩散炼丹遗书，以及纯 CPU 0 显存神经符号编译器 ArchDSL 归档。',
    },
  ],
  links: [
    {
      label: 'GitHub',
      href: 'https://github.com/ChthollySeniorious1105',
      note: '@ChthollySeniorious1105',
      external: true,
    },
    {
      label: '哔哩哔哩',
      href: 'https://space.bilibili.com/491814236',
      note: '珂朵莉酱捏',
      external: true,
    },
    {
      label: '爱发电',
      href: 'https://ifdian.net/a/Chtholli',
      note: 'Chtholli',
      external: true,
    },
    {
      label: 'RSS 订阅',
      href: '/rss.xml',
      note: '阅读器直连',
      external: false,
      reload: true,
    },
  ],
};
