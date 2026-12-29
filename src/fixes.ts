// Common setup errors and what to do about them. The "Stuck?" box on the build
// day page matches what someone pastes against `match`, in the visitor's own
// browser. The first one that fits wins, so keep the most specific at the top.
//
// Taken from https://code.claude.com/docs/en/troubleshoot-install and
// https://code.claude.com/docs/en/errors. Check there when something changes.

export interface Fix {
  id: string;
  /** What the person sees, in the words on their screen. */
  title: string;
  match: RegExp;
  /** One short paragraph. */
  todo: string;
  /** A command to paste, if there is one. */
  commands?: { label: string; code: string }[];
}

const mac = "curl -fsSL https://claude.ai/install.sh | bash";
const windows = "irm https://claude.ai/install.ps1 | iex";

export const fixes: Fix[] = [
  {
    id: "wrong-window",
    title: "'irm' is not recognized",
    match: /['"‘]?irm['"’]? is not recogni[sz]ed/i,
    todo: "You are in Command Prompt, and that command is for PowerShell. Press Windows and X, choose Terminal or PowerShell, and paste it there. The line should start with PS.",
    commands: [{ label: "In PowerShell", code: windows }],
  },
  {
    id: "mac-command-on-windows",
    title: "'bash' is not recognized, or a parameter 'fsSL' error",
    match: /['"‘]?bash['"’]? is not recogni[sz]ed|fsSL|token ['"‘]?&&['"’]? is not a valid/i,
    todo: "That is the command for a different kind of terminal. On Windows, use this one in PowerShell.",
    commands: [{ label: "In PowerShell", code: windows }],
  },
  {
    id: "not-found",
    title: "command not found: claude",
    match: /command not found:? ?claude|claude:? (command )?not found|['"‘]?claude['"’]? is not recogni[sz]ed|not in your PATH/i,
    todo: "Close the terminal, open a new one and try again. If it still says so, your computer doesn't know where Claude Code was put. On a Mac, paste these two lines. On Windows, paste the PowerShell lines and then open a new window.",
    commands: [
      { label: "Mac", code: `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.zshrc\nsource ~/.zshrc` },
      { label: "Linux", code: `echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc\nsource ~/.bashrc` },
      {
        label: "Windows PowerShell",
        code: `$currentPath = [Environment]::GetEnvironmentVariable('PATH', 'User')\n[Environment]::SetEnvironmentVariable('PATH', ("$currentPath;$env:USERPROFILE\\.local\\bin" -replace ';+', ';').TrimStart(';'), 'User')`,
      },
    ],
  },
  {
    id: "login-code",
    title: "Invalid code, or \"That doesn't look like the full code\"",
    match: /invalid code|full code|paste code/i,
    todo: "Go back to the browser page and copy the whole code with its copy button. It has a # in the middle, and the part after it counts too. If it still fails, type /login for a fresh one.",
  },
  {
    id: "forbidden-login",
    title: "403 after signing in",
    match: /request not allowed|403[^]*(login|log in|sign|auth)|(login|log in|sign|auth)[^]*403|forbidden/i,
    todo: "Signed in with a Platform (Console) account? Whoever made the organisation needs to give you the Claude Code or Developer role in its settings. Signed in with a Claude plan? Check that it is a paid one. A work VPN can also cause this, so try with it off.",
  },
  {
    id: "no-credit",
    title: "Credit balance is too low",
    match: /credit balance|insufficient credit|out of (prepaid )?credits/i,
    todo: "Claude Code is using an organisation with no credits in it. Open Billing on platform.claude.com and check that the event's credits are there. If you have more than one organisation, type /logout, start claude again and choose the one with the credits. The monthly API credits that come with some Claude plans don't work in Claude Code.",
  },
  {
    id: "credits-on-plan",
    title: "My event credits don't show, or I hit a plan limit",
    match: /upgrade (to|your) |(usage|session|weekly) limit|desktop app|\bcredits?\b.*(claude\.ai|\bplan\b|\bapp\b|missing|show)/i,
    todo: "You are probably signed in with your Claude.ai plan. The event's credits don't work with a Claude.ai plan or in the desktop app. Open Claude Code in the terminal, type /login, choose \"Anthropic Console account\" and sign in with your account from platform.claude.com. Using your own plan on purpose? Then you have reached its limit, and it resets after a while.",
  },
  {
    id: "not-logged-in",
    title: "Not logged in, or Please run /login",
    match: /not logged in|run \/login|oauth|token (revoked|expired)|login expired|invalid api key|authentication/i,
    todo: "Type /login and sign in again. If that doesn't take, type /logout, close Claude Code and start it again.",
  },
  {
    id: "web-page",
    title: "syntax error near unexpected token '<'",
    match: /unexpected token|<!doctype|<html|\b403\b/i,
    todo: "The installer sent back a web page instead of the program. Wait a minute and try again, or install it another way.",
    commands: [
      { label: "Mac, with Homebrew", code: "brew install --cask claude-code" },
      { label: "Windows", code: "winget install Anthropic.ClaudeCode" },
    ],
  },
  {
    id: "network",
    title: "Could not resolve host",
    match: /could not resolve|failed to connect|timed? ?out|failed to fetch|failed to (get|download)|network|ECONN|ENOTFOUND/i,
    todo: "Your computer can't reach the internet, or something is in the way. Check that you are on the venue's Wi-Fi, turn off any work VPN, or try your phone's hotspot, then run the command again.",
  },
  {
    id: "certificate",
    title: "TLS, SSL or certificate error",
    match: /\b(tls|ssl)\b|certificate/i,
    todo: "This is usually a work laptop checking your traffic, or a clock that is wrong. Turn off the VPN and check the date and time. If it is a work laptop, a phone hotspot sometimes helps. Otherwise ask your IT team.",
  },
  {
    id: "scripts-disabled",
    title: "running scripts is disabled on this system",
    match: /running scripts is disabled/i,
    todo: "This comes from installing with npm on Windows. Use the normal installer in PowerShell instead.",
    commands: [{ label: "In PowerShell", code: windows }],
  },
  {
    id: "permission",
    title: "Permission denied, or EACCES",
    match: /permission denied|EACCES|access is denied/i,
    todo: "Don't add sudo. If you installed with npm, use the normal installer, which needs no special rights. If you see it with the normal installer, call a host over.",
    commands: [{ label: "Mac and Linux", code: mac }],
  },
  {
    id: "old-computer",
    title: "dyld: cannot load, or built for Mac OS X 13.0",
    match: /dyld|built for mac ?os|32-bit/i,
    todo: "Claude Code needs macOS 13 or later, or 64-bit Windows 10 or later. Update if you can. If you can't, pair up with someone. That is a good way to spend a build day anyway.",
  },
  {
    id: "busy",
    title: "Overloaded, 529 or 500 error",
    match: /overloaded|\b529\b|\b500\b|internal server error/i,
    todo: "That one isn't you. Wait a minute, then send the message again. Your work is still there.",
  },
];
