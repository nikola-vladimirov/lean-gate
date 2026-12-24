// The buttons of a code block in an answer (G13), drawn with elements and text nodes only: Copy on every block, and Play on a closed
// shell block. Play runs what the block shows (a console block: the lines listed under it) in a Terminal tab in the chat's folder, and
// only the owner's own click or key starts it. conversation.ts draws the blocks; code-block.ts says what Play would run.
import { setIcon, type App } from 'obsidian'

import { ARM_MS } from './arm'
import { plain } from './chat-view-parts'
import { playOf, programOf, shellOf, type Shell } from './code-block'
import { copy } from './home-ui'
import { isFile } from './run'
import { runBlock } from './terminal'

export interface CodeText { lang: string; s: string; open?: boolean; num?: string }

const COPIED_MS = 2_000
const NAMES: Record<Shell, string> = {
  bash: process.platform === 'win32' ? 'Git Bash' : 'bash', zsh: 'zsh', powershell: 'PowerShell', pwsh: 'PowerShell 7', cmd: 'Command Prompt', batch: 'Command Prompt',
}

// eslint-disable-next-line security/detect-object-injection -- security-ok: the key is one of the Shell type's own
const nameOf = (shell: Shell): string => NAMES[shell]

function iconButton(parent: HTMLElement, icon: string, label: string): HTMLButtonElement {
  const b = parent.createEl('button', { cls: 'clickable-icon lgc-code-btn', attr: { type: 'button', 'aria-label': label } })
  setIcon(b, icon)
  return b
}

export class CodeBlocks {
  private readonly live: HTMLElement // says "Copied" and how Play went: outside the blocks, which are drawn again while an answer streams
  private readonly updaters = new WeakMap<Node, (b: CodeText) => boolean>()
  private timer: number | undefined
  private restore: () => void = () => undefined

  // moved: when the list last scrolled by itself.
  constructor(private readonly app: App, root: HTMLElement, private readonly cwd: () => string, private readonly moved: () => number) {
    this.live = root.createDiv({ cls: 'lgc-sr', attr: { role: 'status' } })
  }

  draw(parent: HTMLElement, first: CodeText): HTMLElement {
    let now = first
    const box = parent.createDiv({ cls: 'lgc-code' })
    const head = box.createDiv({ cls: 'lgc-code-head' })
    head.createSpan({ cls: 'lgc-md-lang', text: now.num === undefined ? now.lang : `${now.num} ${now.lang}` })
    const copyButton = iconButton(head, 'copy', 'Copy code')
    copyButton.addEventListener('click', () => void copy(now.s, () => this.copied(copyButton)))
    const code = box.createEl('pre', { cls: 'lgc-md-code' }).createEl('code', { text: now.s })
    const under = box.createDiv()
    const note = box.createDiv({ cls: 'lgc-code-note' })
    let play: HTMLButtonElement | undefined
    // A block that is still open gets no Play, so half a command never runs.
    const offer = (): void => {
      under.empty()
      play?.remove()
      play = undefined
      const shell = shellOf(now.lang)
      const plan = now.open === true ? undefined : playOf(now.lang, now.s)
      if (shell === undefined || plan === undefined) return
      if ('why' in plan) {
        under.createDiv({ cls: 'lgc-code-note', text: plan.why })
        if (plan.shown !== undefined) under.createEl('pre', { cls: 'lgc-code-shown', text: plan.shown })
        return
      }
      if (plan.picked) {
        under.createDiv({ cls: 'lgc-code-note', text: 'Play runs only these lines:' })
        under.createEl('pre', { cls: 'lgc-code-shown', text: plan.run })
      }
      const { run } = plan
      const button = iconButton(head, 'play', `Run in a ${nameOf(shell)} terminal tab`)
      head.insertBefore(button, copyButton)
      button.addEventListener('click', e => {
        // Only a click or a key of the owner: a click made by code runs nothing.
        if (!e.isTrusted) return
        // A pointer on a page that scrolls while text streams in may meet another block's Play than the one aimed at (a key has detail 0).
        if (e.detail > 0 && Date.now() - this.moved() < ARM_MS) {
          const words = 'Nothing was run: the page had just moved. Press Play again when it stands still.'
          note.setText(words)
          this.live.setText(words)
          return
        }
        void this.start(button, note, shell, run)
      })
      play = button
    }
    offer()
    this.updaters.set(box, next => {
      if (next.lang !== now.lang || next.num !== now.num) return false
      now = next
      code.setText(now.s)
      offer()
      return true
    })
    return box
  }

  // A block that grew while the answer streams keeps its element, so the focus on its buttons stays.
  update(node: Node, b: CodeText): boolean {
    return this.updaters.get(node)?.(b) ?? false
  }

  dispose(): void {
    window.clearTimeout(this.timer)
  }

  private copied(button: HTMLElement): void {
    window.clearTimeout(this.timer)
    this.restore()
    setIcon(button, 'check')
    this.live.setText('Copied')
    this.restore = () => {
      setIcon(button, 'copy')
      this.live.setText('')
    }
    this.timer = window.setTimeout(() => this.restore(), COPIED_MS)
  }

  private async start(button: HTMLButtonElement, note: HTMLElement, shell: Shell, command: string): Promise<void> {
    // Dimmed rather than disabled while it starts, which would take the keyboard focus away.
    if (button.ariaDisabled === 'true') return
    button.ariaDisabled = 'true'
    note.removeClass('is-error')
    const say = (text: string): void => {
      note.setText(text)
      this.live.setText(text)
    }
    try {
      const program = programOf(shell, { platform: process.platform, env: process.env, home: '', isFile })
      if (program === undefined) throw new Error(`${nameOf(shell)} was not found on this PC, so nothing was run. Copy the block instead.`)
      say('Opening a terminal tab...')
      await runBlock(this.app, { shell, program, command, cwd: this.cwd() })
      say(`Runs in a ${nameOf(shell)} terminal tab.`)
    } catch (error) {
      note.addClass('is-error')
      say(plain(error))
    } finally {
      button.ariaDisabled = null
    }
  }
}
