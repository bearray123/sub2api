type MarkdownRenderer = {
  parse: (content: string) => string | Promise<string>
}

type Sanitizer = {
  sanitize: (content: string) => string
}

let markdownRuntimePromise: Promise<{
  marked: MarkdownRenderer
  DOMPurify: Sanitizer
}> | null = null

async function loadMarkdownRuntime() {
  if (!markdownRuntimePromise) {
    markdownRuntimePromise = Promise.all([
      import('marked'),
      import('dompurify')
    ]).then(([markedModule, domPurifyModule]) => {
      markedModule.marked.setOptions({
        breaks: true,
        gfm: true
      })

      return {
        marked: markedModule.marked,
        DOMPurify: domPurifyModule.default
      }
    })
  }

  return markdownRuntimePromise
}

export async function renderMarkdownToHtml(content: string): Promise<string> {
  if (!content) return ''

  const { marked, DOMPurify } = await loadMarkdownRuntime()
  const html = await marked.parse(content)
  return DOMPurify.sanitize(String(html))
}
