import template from './ui/index.html'
import script from './ui/script.client.js'
import style from './ui/style.css'

export const PAGE = template
  .replace('<!-- style -->', () => `<style>\n${style}</style>`)
  .replace('<!-- script -->', () => `<script>\n${script}</script>`)
