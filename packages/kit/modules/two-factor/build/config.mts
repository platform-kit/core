/* AUTHENTICATOR APPS FOLLOW THE MODULE (openspec: two-factor-auth): the local stack's sign-in service enrols and verifies
   them while the two-factor module is on, as every hosted project already does by default, and not while it is off.
   build/assemble.mts keeps these two lines of a site's config.toml in step, as it keeps [db.seed]'s — the rest of the
   file is the site's. */
export function twoFactorToml(toml: string, on: boolean) {
  const v = on ? 'true' : 'false'
  return toml.replace(/(\[auth\.mfa\.totp\][^\[]*?)enroll_enabled\s*=\s*\w+(\s*\n\s*)verify_enabled\s*=\s*\w+/, `$1enroll_enabled = ${v}$2verify_enabled = ${v}`)
}
