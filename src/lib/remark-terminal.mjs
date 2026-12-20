/**
 * 终端记录。
 *
 * 靶机文章里大段的代码块其实是终端会话：一行提示符加命令，后面跟着输出。
 * 这里在 Markdown 阶段把这类代码块拆成「提示符 / 命令 / 输出」，生成好结构再交给后面的管线：
 *
 * - 提示符淡、命令清楚、输出再淡一层（颜色在 global.css 的「终端记录」一节；类名用 tty，因为 term 已被终端彩蛋占用）；
 * - 两条命令之间的输出超过 FOLD_OVER 行时，只露出前 FOLD_KEEP 行，其余收进 <details>；
 * - 每条命令有自己的 id（cmd-1、cmd-2…）和复制按钮，复制时不带提示符；
 * - 换了身份（拿到 www-data、提权到 root）的那条命令和关键命令（扫描、爆破、提权…）标上 data-toc，
 *   正文标题不够三个时，文章页用它们排星座目录；
 * - 顺手从扫描结果里收集开放端口，放进 remarkPluginFrontmatter.terminal 给文章头部用。
 *
 * 没有提示符的代码块原样留给 Shiki 高亮。
 */

/** 输出超过这么多行才折叠 */
const FOLD_OVER = 24
/** 折叠时露出的行数 */
const FOLD_KEEP = 10

/** 可能是终端记录的代码块语言（空表示没写语言） */
const SHELL_LANGS = new Set([
  '',
  'text',
  'txt',
  'plaintext',
  'plain',
  'bash',
  'sh',
  'shell',
  'zsh',
  'console',
  'shellsession',
  'terminal',
  'powershell',
  'ps1',
  'cmd',
])

/**
 * 提示符的写法，按顺序试。每条返回整段提示符（含末尾空格）、身份和是否 root。
 * 身份用来判断「换了一个 shell」：攻击机、www-data、普通用户、root、各种工具的交互界面。
 */
const RULES = [
  // [10:13:49] dingtom@192.168.31.187:~ $ ·(remote) www-data@birthday.hmv:/var/www/html$ ·root@ubuntu:/#
  // 也认 zsh 主题在路径后面带的 git:(master)
  {
    re: /^(?:\[\d{1,2}:\d{2}:\d{2}\] )?(?:\((?:remote|local)\) )?([\w.-]+)@([\w.-]+):([^\s$#]*)(?: git:\([^)\s]*\))? ?([$#])(?= |$) ?/,
    who: m => `${m[1]}@${m[2]}`,
    root: m => m[4] === '#' || m[1] === 'root',
  },
  // [mistic@dpwwn-01 ~]$
  {
    re: /^\[([\w.-]+)@([\w.-]+)(?: [^\]]*)?\]([$#])(?= |$) ?/,
    who: m => `${m[1]}@${m[2]}`,
    root: m => m[3] === '#' || m[1] === 'root',
  },
  // (www-data:/home/wall) $
  {
    re: /^\(([\w.-]+):[^)\s]*\) ?([$#])(?= |$) ?/,
    who: m => m[1],
    root: m => m[2] === '#' || m[1] === 'root',
  },
  // Tentacle:~$ ·localhost:/opt$（busybox 一类只有主机名的提示符；http:// 这类网址不算）
  {
    re: /^([A-Za-z][\w.-]*):(~[^\s$#]*|\/(?!\/)[^\s$#]*)([$#])(?= |$) ?/,
    who: m => m[1],
    root: m => m[3] === '#',
  },
  // bash-5.0# ·sh-4.2$
  {
    re: /^((?:ba|z|da|k)?sh)-\d[\d.]*([$#])(?= |$) ?/,
    who: m => m[1],
    root: m => m[2] === '#',
  },
  // msf6 > ·msf6 exploit(multi/handler) >
  { re: /^msf\d* (?:[\w-]+\([^)]*\) )?>(?= |$) ?/, who: () => 'msf', root: () => false },
  { re: /^meterpreter >(?= |$) ?/, who: () => 'meterpreter', root: () => false },
  { re: /^\*Evil-WinRM\* PS [^>]*>(?= |$) ?/, who: () => 'evil-winrm', root: () => false },
  { re: /^PS [A-Za-z]:\\[^>]*>(?= |$) ?/, who: () => 'powershell', root: () => false },
  { re: /^[A-Z]:\\[^>\s]*>/, who: () => 'cmd', root: () => false },
  { re: /^ftp>(?= |$) ?/, who: () => 'ftp', root: () => false },
  { re: /^sftp>(?= |$) ?/, who: () => 'sftp', root: () => false },
  { re: /^lftp [^>\s]*>(?= |$) ?/, who: () => 'lftp', root: () => false },
  { re: /^smb: \\[^>]*>(?= |$) ?/, who: () => 'smb', root: () => false },
  { re: /^(?:MariaDB|MySQL) \[[^\]]*\]>(?= |$) ?|^mysql>(?= |$) ?/, who: () => 'mysql', root: () => false },
  { re: /^sqlite>(?= |$) ?/, who: () => 'sqlite', root: () => false },
  { re: /^\(local\) pwncat\$(?= |$) ?/, who: () => 'pwncat', root: () => false },
  // ~ # ·/opt/web $ ·/ $（只有路径的提示符）
  {
    re: /^([~/][^\s$#]*) ([$#])(?= |$) ?/,
    who: m => m[2],
    root: m => m[2] === '#',
  },
  // 只有一个 $ 的提示符，后面必须跟着命令
  { re: /^\$ (?=\S)/, who: () => '$', root: () => false },
]

/**
 * 只有一个 # 的行，既可能是 root 的提示符，也可能是注释或 getfacl 一类的输出。
 * 只在同一块里已经认出别的提示符、且后面是常见命令时才算提示符。
 */
const BARE_HASH = /^# (?=(?:id|whoami|cat|ls|cd|sudo|python3?|find|echo|wget|curl|chmod|chown|bash|sh|su|cp|mv|pwd|uname|nc|export|history|ps|ss|netstat|ip|ifconfig)(?: |$))/

/**
 * 工具的交互界面和只有 $ / # 的提示符说明不了「现在是谁」，换到它们不算换身份。
 */
const NOT_IDENTITY = new Set(['$', '#', 'msf', 'meterpreter', 'ftp', 'sftp', 'lftp', 'smb', 'mysql', 'sqlite', 'pwncat', 'bash', 'sh', 'zsh', 'dash', 'ksh', 'cmd', 'powershell', 'evil-winrm'])

/**
 * 进星座目录的命令：扫描、爆破、利用、提权、拿 flag 这些「有分量」的步骤。
 * 其余命令（id、ls、cd…）只在换身份时作为那一段的起点出现。
 */
const KEY_COMMAND = new RegExp(`^(?:sudo\\s+(?:-\\S+\\s+)*)?(?:${[
  'nmap', 'rustscan', 'masscan', 'arp-scan', 'netdiscover', 'fscan',
  'gobuster', 'ffuf', 'feroxbuster', 'dirsearch', 'dirb', 'wfuzz', 'nikto', 'whatweb', 'wpscan',
  'sqlmap', 'hydra', 'medusa', 'john', 'hashcat', 'searchsploit', 'msfconsole', 'msfvenom',
  'ssh', 'nc', 'ncat', 'socat', 'curl', 'python3?', 'php', 'perl', 'ruby', 'sudo', 'su', 'find', 'getcap',
  'linpeas\\S*', 'pspy\\S*', 'enum4linux\\S*', 'smbclient', 'smbmap', 'crackmapexec', 'nxc', 'netexec',
  'impacket-\\S+', 'evil-winrm', 'bloodhound\\S*', 'ldapsearch', 'kerbrute',
  '\\S*GetNPUsers\\S*', '\\S*GetUserSPNs\\S*', '\\S*secretsdump\\S*', '\\S*psexec\\S*',
  'showmount', 'mount', 'chisel', 'ftp', 'mysql', 'tftp', 'snmpwalk', 'onesixtyone', 'redis-cli',
  'git-dumper', 'binwalk', 'steghide', 'stegseek', 'exiftool', 'strings', 'gdb', 'ltrace', 'strace',
  'cat\\s+\\S*(?:flag|user\\.txt|root\\.txt)\\S*',
].join('|')})(?:\\s|$)`)

/** nmap 结果里的开放端口：22/tcp open ssh */
const PORT_LINE = /^(\d{1,5})\/(tcp|udp)\s+open\s+(\S+)/

function matchPrompt(line, allowBareHash) {
  for (const rule of RULES) {
    const m = rule.re.exec(line)
    if (m)
      return { ps: m[0], who: rule.who(m), root: rule.root(m), cmd: line.slice(m[0].length) }
  }
  if (allowBareHash && BARE_HASH.test(line))
    return { ps: '# ', who: '#', root: true, cmd: line.slice(2) }
  return null
}

/** heredoc 的结束标记：cat << EOF、cat <<-'EOF' */
function heredocEnd(cmd) {
  const m = /<<-?\s*(['"]?)([A-Za-z_]\w*)\1/.exec(cmd)
  return m ? m[2] : null
}

/**
 * 把一个代码块拆成若干步。每步是 { prompt, input, out }：
 * prompt 为空的那一步是第一条命令之前的输出；input 是命令的各行，续行带自己的提示符（如 heredoc 的 "> "）。
 * 一个提示符都没认出来时返回 null。
 */
export function parseSession(text) {
  const lines = text.replace(/\r/g, '').split('\n')
  const hasPrompt = lines.some(line => matchPrompt(line, false))
  if (!hasPrompt)
    return null

  const steps = []
  let cur = { prompt: null, input: [], out: [] }
  steps.push(cur)

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const prompt = matchPrompt(line, true)
    if (!prompt) {
      cur.out.push(line)
      continue
    }

    cur = { prompt, input: [{ ps: '', text: prompt.cmd }], out: [] }
    steps.push(cur)

    // 续行：上一行以反斜杠结尾，或交互式 shell 打出的 "> "
    while (i + 1 < lines.length) {
      const last = cur.input[cur.input.length - 1].text
      const next = lines[i + 1]
      if (/\\$/.test(last) && !matchPrompt(next, true)) {
        cur.input.push({ ps: '', text: next })
        i++
      }
      else if (/^>(?: |$)/.test(next)) {
        cur.input.push({ ps: next.startsWith('> ') ? '> ' : '>', text: next.replace(/^> ?/, '') })
        i++
      }
      else {
        break
      }
    }

    // heredoc 没有 "> " 提示符的写法：一直到结束标记都算命令输入（找不到结束标记就不当回事）
    const end = heredocEnd(cur.input.map(part => part.text).join('\n'))
    if (end && !cur.input.some(part => part.text.trim() === end)) {
      const stop = lines.findIndex((l, j) => j > i && l.trim() === end)
      if (stop !== -1) {
        for (let j = i + 1; j <= stop; j++)
          cur.input.push({ ps: '', text: lines[j] })
        i = stop
      }
    }
  }

  for (const step of steps) {
    while (step.out.length && !step.out[0].trim())
      step.out.shift()
    while (step.out.length && !step.out[step.out.length - 1].trim())
      step.out.pop()
  }
  return steps.filter(step => step.prompt || step.out.length)
}

/* ───────── hast 小工具 ───────── */

function h(tagName, properties = {}, children = []) {
  return { type: 'element', tagName, properties, children }
}

function text(value) {
  return { type: 'text', value }
}

function outBlock(lines) {
  return h('div', { className: ['tty__out'] }, [text(lines.join('\n'))])
}

function renderOutput(lines) {
  if (!lines.length)
    return []
  if (lines.length <= FOLD_OVER)
    return [outBlock(lines)]
  const rest = lines.length - FOLD_KEEP
  return [
    outBlock(lines.slice(0, FOLD_KEEP)),
    h('details', { className: ['tty__more'] }, [
      h('summary', { className: ['tty__fold'] }, [
        h('span', { className: ['tty__fold-open'] }, [text(`展开其余 ${rest} 行`)]),
        h('span', { className: ['tty__fold-close'] }, [text(`收起这 ${rest} 行`)]),
      ]),
      outBlock(lines.slice(FOLD_KEEP)),
    ]),
  ]
}

/** 提示符长过这么多字符，窄屏上就让它单独占一行，命令另起一行从头写 */
const LONG_PROMPT = 14

function renderCommand(step, id, toc) {
  const { prompt, input } = step
  const psClass = ['tty__ps', ...(prompt.ps.length > LONG_PROMPT ? ['tty__ps--long'] : [])]
  const inputChildren = []
  input.forEach((part, index) => {
    if (index > 0)
      inputChildren.push(text('\n'))
    if (part.ps)
      inputChildren.push(h('span', { className: ['tty__ps'] }, [text(part.ps)]))
    inputChildren.push(text(part.text))
  })
  // 提示符和命令放在同一个行内盒子里：续行从行首开始，和真终端一样，不会缩进到提示符后面
  const children = [h('span', { className: ['tty__line'] }, [
    h('span', { className: psClass }, [text(prompt.ps)]),
    h('span', { className: ['tty__in'] }, inputChildren),
  ])]

  const command = input.map(part => part.text).join('\n')
  if (command.trim())
    children.push(h('button', { type: 'button', className: ['tty__copy'], ariaLabel: '复制这条命令', title: '复制这条命令' }))

  const properties = {
    className: ['tty__cmd', ...(prompt.root ? ['tty__cmd--root'] : [])],
    id,
    dataWho: prompt.who,
  }
  if (toc)
    properties.dataToc = String(toc)
  return h('div', properties, children)
}

/* ───────── remark 插件 ───────── */

export default function remarkTerminal() {
  return (tree, file) => {
    let counter = 0
    let lastWho = null
    let seenTools = new Set()
    let tocCount = 0
    const ports = new Map()
    let portsAt = null

    const transform = (node) => {
      const lang = (node.lang ?? '').toLowerCase()
      const source = node.value ?? ''

      // 开放端口：所有代码块里都找，记下第一次出现时所在的那条命令
      const collectPorts = (lines, at) => {
        for (const line of lines) {
          const m = PORT_LINE.exec(line)
          if (!m)
            continue
          const key = `${m[1]}/${m[2]}`
          if (!ports.has(key))
            ports.set(key, { port: Number(m[1]), proto: m[2], service: m[3] })
          portsAt ??= at
        }
      }

      const steps = SHELL_LANGS.has(lang) ? parseSession(source) : null
      if (!steps) {
        collectPorts(source.split('\n'), null)
        return null
      }

      const body = []
      for (const step of steps) {
        const stepChildren = []
        let id = null
        if (step.prompt) {
          id = `cmd-${++counter}`
          const command = step.input.map(part => part.text).join(' ').trim()
          // 第一条命令和换了身份的那条是星（二级）；关键命令是星点（三级），
          // 同一段身份里同一个工具只记第一次，连着十条 curl 只留一颗
          let toc = 0
          if (command) {
            const { who } = step.prompt
            const tool = command.replace(/^sudo\s+(?:-\S+\s+)*/, '').split(/\s+/)[0]
            if (lastWho === null || (!NOT_IDENTITY.has(who) && who !== lastWho)) {
              toc = 2
              lastWho = who
              seenTools = new Set([tool])
            }
            else if (KEY_COMMAND.test(command) && !seenTools.has(tool)) {
              toc = 3
              seenTools.add(tool)
            }
          }
          if (toc)
            tocCount++
          stepChildren.push(renderCommand(step, id, toc))
        }
        collectPorts(step.out, id)
        stepChildren.push(...renderOutput(step.out))
        body.push(h('div', { className: ['tty__step'] }, stepChildren))
      }

      return {
        type: 'terminalSession',
        data: {
          hName: 'div',
          hProperties: { className: ['tty'] },
          hChildren: [
            h('span', { className: ['tty__label'] }, [text('shell')]),
            h('button', { type: 'button', className: ['tty__copyall'] }, [text('复制全部')]),
            h('div', { className: ['tty__scroll'] }, [
              h('div', { className: ['tty__body'] }, body),
            ]),
          ],
        },
      }
    }

    const walk = (parent) => {
      if (!Array.isArray(parent.children))
        return
      parent.children = parent.children.map((child) => {
        if (child.type === 'code')
          return transform(child) ?? child
        walk(child)
        return child
      })
    }
    walk(tree)

    const frontmatter = file.data.astro?.frontmatter
    if (frontmatter) {
      frontmatter.terminal = {
        toc: tocCount,
        ports: [...ports.values()].sort((a, b) => a.port - b.port || a.proto.localeCompare(b.proto)),
        portsAt,
      }
    }
  }
}
