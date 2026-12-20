/**
 * 站点信息。改这里就够，不用动组件。
 */

export const SITE = {
  title: 'DingTom的博客',
  description: '记录我的学习和生活',
  url: 'https://blog.dingtom.xyz',
  author: {
    name: 'DingTom',
    avatar: '/avatar.jpg',
    bio: 'where is my shell?',
  },
  social: [
    {
      name: 'GitHub',
      link: 'https://github.com/DingTom23',
      icon: 'github',
      primary: true,
    },
    {
      name: 'MazeSec QQ 群 321948805（不是我的群，是 Maze-Sec 的公开群）',
      link: 'https://qm.qq.com/cgi-bin/qm/qr?k=3qGlWiq-XWQy8XzUx5_V6UirlWfTWcWV&jump_from=webapi&authKey=uanbVzLPkjpUa+JAphWH/uMEFnSRg3dw+Sj+s4UQSBprbS2hkQb2YnnO8kyzd6lh',
      icon: 'qq',
    },
    {
      name: '哔哩哔哩',
      link: 'https://space.bilibili.com/401425926',
      icon: 'bilibili',
    },
  ],
} as const

export type SocialIcon = 'github' | 'qq' | 'bilibili'

export interface CategoryConfig {
  /** pages/posts 下的文件夹名 */
  id: string
  /** 侧边栏里显示的名字 */
  label: string
  /**
   * 分类内文章的排列顺序：
   * asc  按时间从早到晚（课程），desc 按时间从晚到早（靶机、随笔）
   */
  order?: 'asc' | 'desc'
}

/** 侧边栏的分类顺序。没列出的文件夹按字母排在后面。 */
export const CATEGORIES: CategoryConfig[] = [
  { id: 'computer-organization', label: '计算机组成原理', order: 'asc' },
  { id: 'operating-systems', label: '计算机操作系统', order: 'asc' },
  { id: 'reverse', label: '逆向研究' },
  { id: 'AI4Math', label: 'AI4Math' },
  { id: 'MazeSec', label: 'MazeSec' },
  { id: 'HackMyVM', label: 'HackMyVM' },
  { id: 'Vulnyx', label: 'Vulnyx' },
  { id: 'ULab', label: 'ULab' },
  { id: 'HackTheBox', label: 'HackTheBox' },
  { id: 'TryHackMe', label: 'TryHackMe' },
  { id: 'VulnHub', label: 'VulnHub' },
  { id: 'TheHackersLabs', label: 'TheHackersLabs' },
  { id: 'others', label: '其他靶机' },
]

export function categoryConfig(id: string): CategoryConfig | undefined {
  return CATEGORIES.find(category => category.id === id)
}

export function categoryLabel(id: string): string {
  return categoryConfig(id)?.label ?? id
}
