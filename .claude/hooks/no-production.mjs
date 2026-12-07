/*
 * No tool call reaches production from this machine, not even to read.
 *
 * Production is the hosted Supabase project, the live site, and Render, which deploys main.
 * Work here runs on the local and test stacks; production changes only through James's own push.
 * This hook refuses, before it runs, any shell command, web fetch or browser step that names a
 * production host, uses a deploy credential, or runs a command that acts on a remote project.
 * A refusal is final: change the plan, do not reword the command to get past it.
 */
let input = ''
for await (const chunk of process.stdin) input += chunk

let payload
try {
  payload = JSON.parse(input)
} catch (error) {
  console.error(`no-production hook could not parse Claude's input: ${error.message}`)
  process.exit(2)
}

const tool = String(payload?.tool_name || '')
const args = payload?.tool_input ?? {}
const text = tool === 'Bash' ? String(args.command || '') : JSON.stringify(args)

/* an email address on the domain is an address, not a request to the site */
const scrubbed = text.replace(/(^|[^\w.+:/-])[\w.+-]+@(?:[\w-]+\.)*dharmalab\\?\.net\b/gi, '$1<address>')

const hosts = [
  [/cmnrikzrwtocdmdbonix/i, 'the production Supabase project'],
  [/(?:^|[^\w-])(?:[\w-]+\.)*dharmalab\\?\.net\b/i, 'the production site'],
  [/(?:[\w-]+\.)*supabase\\?\.(?:co|com|in)\b/i, 'a hosted Supabase project or the Supabase API'],
  [/(?:[\w-]+\.)*(?:render\\?\.com|onrender\\?\.com)\b/i, 'Render'],
]

const commands = [
  [/\bSUPABASE_(?:ACCESS_TOKEN|PROD_REF|DB_PASSWORD)\b|\bRENDER_API_KEY\b/, 'a production deploy credential'],
  [/\bsupabase\b[^|;&\n]*\s--(?:project-ref|linked|db-url)\b/, 'a supabase command aimed at a remote project'],
  [/\bsupabase\s+(?:link|unlink|login|logout|secrets|projects|orgs|branches|sso|domains|vanity-subdomains|network-bans|network-restrictions|ssl-enforcement|postgres-config|snippets|backups)\b/, 'a supabase command that acts on a hosted project'],
  [/\bsupabase\s+(?:db\s+(?:push|pull|dump|remote)|functions\s+(?:deploy|delete|download|list)|migration\s+(?:repair|fetch|list)|config\s+push|storage\s|inspect\s)/, 'a supabase command that acts on a hosted project'],
  [/\bplatformkit\b[^|;&\n]*\s(?:deploy|functions\s+deploy)\b/, 'the production deploy'],
  [/\b(?:npm|pnpm|yarn)\s+(?:run\s+)?deploy\b|\bbuild\/deploy\.m[jt]s\b/, 'the production deploy'],
  [/\bplatformkit\b[^|;&\n]*\s--production\b[^|;&\n]*\s--db\b|\bplatformkit\b[^|;&\n]*\s--db\b[^|;&\n]*\s--production\b/, 'a schema comparison against the production database'],
  [/(?:^|[\s;&|(])render\s+(?:deploys?|services|jobs|ssh|psql|login|logs|blueprints?)\b/, 'the Render CLI'],
]

const hit = [...hosts.map(([re, what]) => [re.test(scrubbed), what]), ...(tool === 'Bash' ? commands.map(([re, what]) => [re.test(text), what]) : [])].find(([matched]) => matched)

if (hit) {
  console.error(
    `Blocked: this ${tool} call would touch ${hit[1]}. Production is never touched from this machine, ` +
    'not even to read: no CLI, request, browser visit or secret against it. Use the local or test stack; ' +
    'anything that needs production is James\'s to do. Do not reword the call to get past this.'
  )
  process.exit(2)
}
