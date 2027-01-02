#!/usr/bin/env node
// Render the project's Markdown through a small first-party site shell.
//
// Sources stay where they are: guides in docs/, checks and policies beside their
// code, skill procedures in plugins/. This script is the only place that knows
// which sources become public routes, so a new page is added once, here.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const MarkdownIt = require('markdown-it');

const root = path.resolve(__dirname, '..');
const target = path.resolve(process.argv[2] || path.join(root, 'site'));
const siteUrl = 'https://security.szolotov.com';
const repoUrl = 'https://github.com/greenblacked/security-toolbox';
const home = fs.readFileSync(path.join(root, 'site/index.html'), 'utf8');
const mainNav = home.match(/<nav class="site-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];
if (!mainNav) throw new Error('Homepage main navigation is missing');
let sourceRevision;
try {
  sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
} catch {
  sourceRevision = process.env.GITHUB_SHA;
}
if (!/^[a-f0-9]{40}$/.test(sourceRevision || '')) sourceRevision = null;

const escape = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;','<': '&lt;','>': '&gt;','"': '&quot;',"'": '&#39;'}[c]));
const titleCase = s => s.split('-').map(w => w ? w[0].toUpperCase() + w.slice(1) : w).join(' ');

/** Split YAML front matter from the body. Skills carry name/description there. */
function frontMatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/.exec(text);
  if (!match) return {data: {}, body: text};
  const data = {};
  for (const line of match[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(line);
    if (!pair) continue;
    let value = pair[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) {
      try { value = JSON.parse(value); } catch { value = value.slice(1, -1); }
    }
    data[pair[1]] = value;
  }
  return {data, body: text.slice(match[0].length)};
}

const firstHeading = text => ((/^#[ \t]+(.+)$/m.exec(text) || [null, ''])[1] || '').trim();

/** The description's leading clause, before its "Use when" trigger list. */
function summarise(description, body) {
  const clause = description ? description.split(/\s+Use when\s+/)[0].trim() : '';
  if (clause) return clause;
  const paragraph = body.split(/\r?\n\r?\n/).find(block => block.trim() && !block.startsWith('#') && !block.startsWith('-'));
  return paragraph ? paragraph.trim().replace(/\s+/g, ' ') : '';
}

// ---------------------------------------------------------------- page manifest
const pages = [];
const add = (group, label, source, url, extra = {}) => {
  pages.push({group, label, source, url, ...extra});
};

add('overview', 'Security operations flow', 'docs/start.md', '/start/');
add('overview', 'Red, blue, and purple teams', 'docs/teams.md', '/teams/');
add('overview', 'Glossary', 'docs/glossary.md', '/glossary/');
add('overview', 'Security domains', 'docs/index.md', '/about/');
add('overview', 'Project story', 'docs/story.md', '/story/');
add('overview', 'Contributing', 'docs/contributing.md', '/contributing/');

add('guides', 'Kubernetes / GKE', 'docs/kubernetes/index.md', '/kubernetes/');
add('guides', 'Google Cloud', 'docs/gcp/index.md', '/gcp/');
add('guides', 'Terraform', 'docs/terraform/index.md', '/terraform/');
add('guides', 'GitHub Actions', 'docs/github/index.md', '/github/');
add('guides', 'GitLab CI runner isolation', 'docs/gitlab/index.md', '/gitlab/');
add('guides', 'Cloudflare Workers deployment security', 'docs/cloudflare/index.md', '/cloudflare/');
add('guides', 'Supply chain', 'docs/supply-chain/index.md', '/supply-chain/');
add('guides', 'Secrets', 'docs/secrets/index.md', '/secrets/');
add('guides', 'Pipeline security gates', 'docs/pipeline-security/index.md', '/pipeline-security/');
add('guides', 'Run a check as a CI gate', 'docs/ci-gate/index.md', '/ci-gate/');
add('guides', 'Release verification', 'docs/release-trust/index.md', '/release-trust/');
add('guides', 'Kubernetes runtime checks', 'docs/runtime-controls/index.md', '/runtime-controls/');
add('guides', 'Vulnerability remediation', 'docs/remediation/index.md', '/remediation/');
add('guides', 'AI assistants and agents', 'docs/ai-assistants/index.md', '/ai-assistants/');
add('guides', 'Security engineering practice', 'docs/security-engineering/index.md', '/security-engineering/');
add('guides', 'Worked security examples', 'docs/worked-examples/index.md', '/worked-examples/');

add('checks', 'Checks', 'checks/README.md', '/checks/');
add('checks', 'GKE hardening check', 'checks/gke/README.md', '/checks/gke/');
add('checks', 'Kubernetes workload check', 'checks/kubernetes/README.md', '/checks/kubernetes/');
add('checks', 'GCP IAM baseline check', 'checks/gcp/README.md', '/checks/gcp/');
add('checks', 'GitHub Actions checklist', 'checks/github/actions-hardening.md', '/checks/github-actions/');

add('policies', 'Policies', 'policies/README.md', '/policies/');
add('policies', 'Terraform GCP policy', 'docs/policies/terraform.md', '/policies/terraform/');
add('policies', 'Kubernetes pod security policy', 'docs/policies/kubernetes.md', '/policies/kubernetes/');
add('policies', 'Checkov GCP checks', 'docs/policies/checkov.md', '/policies/checkov/');

add('labs', 'Hands-on security labs', 'docs/labs/index.md', '/labs/');
add('labs', 'Threat model to backlog', 'docs/labs/threat-model.md', '/labs/threat-model/');
add('labs', 'GKE configuration review', 'docs/labs/gke-configuration.md', '/labs/gke-configuration/');
add('labs', 'Terraform policy gate', 'docs/labs/terraform-policy.md', '/labs/terraform-policy/');
add('labs', 'Kubernetes workload review', 'docs/labs/kubernetes-workload.md', '/labs/kubernetes-workload/');
add('labs', 'Verify Kubernetes Pod Security Admission', 'docs/labs/pod-security-admission.md', '/labs/pod-security-admission/');
add('labs', 'Verify TLS certificate rotation', 'docs/labs/tls-rotation.md', '/labs/tls-rotation/');
add('labs', 'Review AI tool authorization', 'docs/labs/ai-tool-authorization.md', '/labs/ai-tool-authorization/');
add('labs', 'Decide when to retire a Kubernetes credential', 'docs/labs/credential-rotation.md', '/labs/credential-rotation/');
add('labs', 'Scope a credential exposed in a CI artifact', 'docs/labs/credential-exposure.md', '/labs/credential-exposure/');
add('labs', 'CI identity claims', 'docs/labs/ci-identity.md', '/labs/ci-identity/');
add('labs', 'Artifact provenance gate', 'docs/labs/artifact-provenance.md', '/labs/artifact-provenance/');
add('labs', 'Dependency remediation queue', 'docs/labs/dependency-triage.md', '/labs/dependency-triage/');
add('labs', 'Detection rule regression', 'docs/labs/detection-regression.md', '/labs/detection-regression/');
add('labs', 'API authorization and tenant isolation', 'docs/labs/api-authorization.md', '/labs/api-authorization/');
add('labs', 'Telemetry health and incident timeline', 'docs/labs/response-timeline.md', '/labs/response-timeline/');
add('labs', 'Incident triage and evidence custody', 'docs/labs/evidence-custody.md', '/labs/evidence-custody/');
add('labs', 'Choose a trusted restore point', 'docs/labs/trusted-restore-point.md', '/labs/trusted-restore-point/');
add('labs', 'Service restore and recovery objectives', 'docs/labs/service-restore.md', '/labs/service-restore/');

// Skills are published from the plugin that ships them: SKILL.md is the page and
// each references/*.md is a sub-page, so the procedure a reader gets here is the
// same one an agent loads.
const SKILL_LABELS = {'iac-review': 'IaC Review', 'threat-model': 'Threat Model'};
const skillDir = path.join(root, 'plugins/security/skills');
const skillNames = fs.readdirSync(skillDir, {withFileTypes: true})
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();

const skills = skillNames.map(name => {
  const source = `plugins/security/skills/${name}/SKILL.md`;
  const {data, body} = frontMatter(fs.readFileSync(path.join(root, source), 'utf8'));
  return {
    name,
    source,
    body,
    url: `/skills/${name}/`,
    label: SKILL_LABELS[name] || titleCase(name),
    title: firstHeading(body) || titleCase(name),
    summary: summarise(data.description || '', body),
  };
});

const references = skills.flatMap(skill => {
  const dir = path.join(skillDir, skill.name, 'references');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(file => file.endsWith('.md')).sort().map(file => {
    const source = `plugins/security/skills/${skill.name}/references/${file}`;
    const body = frontMatter(fs.readFileSync(path.join(root, source), 'utf8')).body;
    return {
      skill: skill.name,
      source,
      body,
      url: `/skills/${skill.name}/${file.replace(/\.md$/, '')}/`,
      // The H1 is a sentence describing the reference; the filename is the label.
      label: titleCase(file.replace(/\.md$/, '')),
    };
  });
});

// Use short task descriptions in the directory. The source procedure supplies
// its own scope and details on the page readers open.
const skillCatalog = {
  'Review changes and access': {
    'access-review': 'Use permission telemetry to review grants and test reductions in audit mode.',
    'dependency-triage': 'Prioritise dependency alerts by reachability, urgency, and the available fix.',
    'iac-review': 'Review Terraform and OpenTofu plans for blast radius, replacements, drift, and policy findings.',
    'security-review': 'Review a code change for security defects and report findings with evidence and fixes.',
    'threat-model': 'Map data flows and trust boundaries, then decide which threats need mitigation.',
  },
  'Harden systems and credentials': {
    'certificate-automation': 'Inventory certificates, automate renewal, and verify what endpoints serve.',
    'host-hardening': 'Audit a Linux or Unix host against a baseline and verify changes on a canary.',
    'image-hardening': 'Build or audit container images for minimal privileges, pinned inputs, and verifiable provenance.',
    'secret-rotation': 'Rotate or revoke credentials and verify consumer adoption before removing the old credential.',
  },
  'Detect and respond': {
    'compromise-evidence-preservation': 'Capture and verify evidence from a suspected compromise while preserving chain of custody.',
    'detection-engineering': 'Write detection rules, test them against representative events, and measure alert volume.',
    'intrusion-timeline': 'Rebuild what an actor did from preserved audit logs and bound the blast radius by permissions.',
  },
};
const catalogued = new Set(Object.values(skillCatalog).flatMap(group => Object.keys(group)));
const skillGroups = [
  ...Object.entries(skillCatalog).map(([heading, descriptions]) => [
    heading,
    skills.filter(skill => Object.hasOwn(descriptions, skill.name))
      .map(skill => ({...skill, summary: descriptions[skill.name]})),
  ]),
  ['Additional procedures', skills.filter(skill => !catalogued.has(skill.name))],
];
const skillsIndex = [
  '# Security skills',
  'Choose a defensive procedure for your task. Each skill includes the full workflow and any supporting reference files.',
  ...skillGroups.filter(([, items]) => items.length).flatMap(([heading, items]) => [
    `## ${heading}`,
    items.map(skill => `- [**${skill.label}**  \n  ${skill.summary}](${skill.url})`).join('\n'),
  ]),
].join('\n\n');

add('skills', 'Security skills', null, '/skills/', {markdown: skillsIndex});
for (const skill of skills) {
  const files = references.filter(item => item.skill === skill.name);
  let markdown = skill.body;
  // Authored reference lists pair each file with its usage notes. For skills
  // without a list, use the reference document titles.
  if (files.length && !/^## Reference files$/m.test(markdown)) {
    const links = files.map(file => `- [${firstHeading(file.body) || file.label}](${file.url})`);
    markdown += '\n\n## Reference files\n\n' + links.join('\n');
  }
  add('skills', skill.label, skill.source, skill.url, {markdown});
  for (const reference of files) {
    add('skills', reference.label, reference.source, reference.url, {
      markdown: reference.body, reference: true, parent: skill.url,
    });
  }
}

// Decorative paths share a 20-unit grid. The summary text names each group.
const GROUP_ICONS = {
  overview: 'M3 3h6v6H3z M12 3h5v6h-5z M3 12h6v5H3z M12 12h5v5h-5z',
  guides: 'M10 5Q6 2 2 4v12q4-2 8 1 4-3 8-1V4q-4-2-8 1v12',
  checks: 'M3 5l2 2 3-4 M11 5h6 M3 13l2 2 3-4 M11 13h6',
  policies: 'M10 2l7 3v5q0 5-7 8-7-3-7-8V5z M7 10l2 2 4-5',
  labs: 'M7 2h6 M8 2v6L3 16q-.5 2 2 2h10q2.5 0 2-2l-5-8V2 M6 12h8',
  skills: 'M2 4h16v12H2z M5 8l2 2-2 2 M10 12h4',
};

const GROUP_LABELS = {
  overview: 'Overview', guides: 'Guides', checks: 'Checks', policies: 'Policies', labs: 'Labs', skills: 'Skills',
};

// Existing Markdown links that point at repository paths keep working.
const aliases = {
  'checks/gke/': '/checks/gke/', 'checks/kubernetes/': '/checks/kubernetes/',
  'checks/gcp/': '/checks/gcp/',
  'checks/github/': '/checks/github-actions/', 'policies/': '/policies/',
  'checks/gke/gke-report.sh': '/checks/gke/',
  'checks/gcp/iam-report.sh': '/checks/gcp/',
  'checks/kubernetes/cis-workload-report.sh': '/checks/kubernetes/',
  'policies/opa/terraform/gcp.rego': '/policies/terraform/',
  'policies/opa/kubernetes/pod_security.rego': '/policies/kubernetes/',
  'policies/checkov/checks': '/policies/checkov/',
  ...Object.fromEntries(skills.map(skill => [skill.source, skill.url])),
};
const bySource = new Map(pages.filter(page => page.source).map(page => [page.source, page.url]));
const routes = new Set(['/', '/search/', ...pages.map(page => page.url)]);

// ------------------------------------------------------------------- rendering
const md = new MarkdownIt({html: false, linkify: false});

const linkOpen = md.renderer.rules.link_open ||
  ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx];
  const href = token.attrGet('href');
  if (href) {
    const own = [
      'https://github.com/greenblacked/security-toolbox/blob/main/',
      'https://github.com/greenblacked/security-toolbox/tree/main/',
    ].find(prefix => href.startsWith(prefix));
    const relative = !/^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(href);
    if (relative || own) {
      const [file, fragment = ''] = (relative ? href : href.slice(own.length)).split('#');
      const dest = relative
        ? path.posix.normalize(path.posix.join(path.posix.dirname(env.source), file))
        : file;
      const normalized = dest.endsWith('/') ? dest : dest + '/';
      const route = aliases[dest] || aliases[normalized] || bySource.get(dest);
      if (!route) throw new Error(`Unresolved local link ${href} in ${env.source}`);
      token.attrSet('href', route + (fragment ? '#' + fragment : ''));
    } else if (href.startsWith('/')) {
      // Absolute internal links never passed through the resolver before, so a
      // renamed route could ship a 404. Validate them the same way.
      const pathname = href.split('#')[0].split('?')[0];
      const asset = /\.[a-z0-9]+$/i.test(pathname);
      if (pathname && !asset && !routes.has(pathname)) {
        throw new Error(`Unresolved absolute link ${href} in ${env.source}`);
      }
    }
  }
  return linkOpen(tokens, idx, options, env, self);
};
// Keep the table's native layout and semantics inside a locally scrollable container.
md.renderer.rules.table_open = (tokens, index, options, env) => {
  const columns = [];
  for (let i = index + 1; i < tokens.length && tokens[i].type !== 'thead_close'; i++) {
    if (tokens[i].type === 'inline') columns.push(inlineText(tokens[i]));
  }
  env.tables = (env.tables || 0) + 1;
  const label = columns.length ? `Table ${env.tables}: ${columns.join(', ')}` : `Table ${env.tables}`;
  return `<div class="table-scroll" data-table-label="${escape(label)}">\n<table>\n`;
};
md.renderer.rules.table_close = () => '</table>\n</div>\n<p class="table-scroll-hint" aria-hidden="true">Scroll table horizontally ↔</p>\n';

// Every code block gets a copy button. The markup is built here because the CSP
// allows no inline script; the button stays hidden until code-copy.js runs, so a
// reader without JavaScript sees the code and no dead control. Each button names
// its own block, because a page of six buttons all called "Copy" is a tab order
// nobody can navigate.
const wrapCode = (render, tokens, idx, options, env, self) => {
  const language = (tokens[idx].info || '').trim().split(/\s+/)[0];
  env.codeBlocks = (env.codeBlocks || 0) + 1;
  const what = `${language ? language + ' ' : ''}code block ${env.codeBlocks}`;
  return `<div class="code-block"><div class="code-toolbar"><span>${escape(language || 'Code')}</span><button class="copy-code" type="button" aria-label="Copy ${escape(what)}" hidden>Copy</button></div>${render(tokens, idx, options, env, self).replace('<pre>', '<pre tabindex="0">')}</div>\n`;
};
for (const rule of ['fence', 'code_block']) {
  const render = md.renderer.rules[rule] ||
    ((tokens, idx, options, env, self) => self.renderToken(tokens, idx, options));
  md.renderer.rules[rule] = (tokens, idx, options, env, self) =>
    wrapCode(render, tokens, idx, options, env, self);
}

const plainText = content => content.replace(/\s+/g, ' ').trim();

/** Text of an inline token without Markdown syntax: link targets, backticks. */
const inlineText = token => plainText((token.children || [])
  .map(child => (child.type === 'text' || child.type === 'code_inline') ? child.content : (child.type === 'softbreak' || child.type === 'hardbreak') ? ' ' : '')
  .join(''));

/** The page's own first paragraph, used for the description and social cards. */
function leadParagraph(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'paragraph_open') continue;
    const inline = tokens[i + 1];
    if (inline && inline.type === 'inline') {
      const text = inlineText(inline);
      if (!text) continue;
      // The audience line states who the page is for, not what it covers, so it
      // is never the summary a search result or social card shows.
      if (/^who this is for\b/i.test(text)) continue;
      return text;
    }
  }
  return '';
}

function truncate(text, limit = 155) {
  if (text.length <= limit) return text;
  return text.slice(0, limit - 1).replace(/[\s,;:]+\S*$/, '') + '…';
}

function lastUpdated(source) {
  if (!source) return null;
  // A checkout without history (shallow clone, exported tree) simply has no date
  // to show; keep git's stderr out of the build log either way.
  const options = {cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']};
  try {
    if (execFileSync('git', ['rev-parse', '--is-shallow-repository'], options).trim() === 'true') return null;
    return execFileSync('git', ['log', '-1', '--format=%cs', '--', source], options).trim() || null;
  } catch {
    return null;
  }
}

const searchItems = [];
const sitemap = [];

for (const page of pages) {
  const source = page.source || 'generated';
  let markdown = page.markdown;
  if (markdown === undefined) markdown = fs.readFileSync(path.join(root, page.source), 'utf8');
  if (page.url === '/policies/') {
    markdown += '\n## Policy details\n\n- [Terraform GCP policy](/policies/terraform/)\n- [Kubernetes pod security policy](/policies/kubernetes/)\n- [Checkov GCP checks](/policies/checkov/)\n';
  }
  const env = {source};
  const tokens = md.parse(markdown, env);
  // Preserve the former reference panel fragment on the unified list.
  if (page.group === 'skills' && !page.reference) {
    const heading = tokens.findIndex((token, i) => token.type === 'heading_open' &&
      token.tag === 'h2' && inlineText(tokens[i + 1]) === 'Reference files');
    const list = tokens[heading + 3];
    if (heading >= 0 && list?.type === 'bullet_list_open') {
      list.attrSet('id', 'reference-title');
      list.attrSet('class', 'reference-list');
    }
  }
  const ids = new Map();
  const toc = [];
  const skillProcedure = page.group === 'skills' && page.url !== '/skills/' && !page.reference;
  const lead = {text: ''};
  let currentHeading;
  let section = lead;
  for (const [index, token] of tokens.entries()) {
    if (page.url === '/skills/' && token.type === 'bullet_list_open') token.attrSet('role', 'list');
    if (token.type === 'heading_open') {
      const title = inlineText(tokens[index + 1]).replace(/[`*_]/g, '');
      const base = title.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-') || 'section';
      const count = ids.get(base) || 0;
      ids.set(base, count + 1);
      const id = count ? `${base}-${count}` : base;
      token.attrSet('id', id);
      if (token.tag === 'h2') {
        const workflow = skillProcedure && /^workflow(?:\s+\([^)]*\))?$/i.test(title);
        currentHeading = {id, title, text: '', steps: workflow ? [] : null};
        section = currentHeading;
        toc.push(currentHeading);
        token.attrSet('tabindex', '-1');
      } else if (token.tag === 'h3' && currentHeading?.steps) {
        section = currentHeading;
        if (/^\d+\.\s/.test(title)) {
          section = {id, title, text: ''};
          currentHeading.steps.push(section);
          token.attrSet('tabindex', '-1');
        }
      }
    } else if (token.type === 'inline') {
      section.text += ' ' + inlineText(token);
    } else if (token.type === 'fence' && /^(?:bash|sh|zsh|shell|console)(?:\s|$)/i.test(token.info.trim())) {
      // Index command names and paths without adding configuration dumps.
      section.text += ' ' + token.content.slice(0, 512);
    }
  }
  const content = md.renderer.render(tokens, md.options, env);

  // Index the page, its sections, and the numbered steps as distinct link targets.
  const sections = toc.flatMap(({steps, ...heading}) => [heading, ...(steps || [])]);
  for (const entry of [lead, ...sections]) entry.text = plainText(entry.text);
  const description = truncate(leadParagraph(tokens) || page.label);
  searchItems.push({
    title: page.label,
    category: page.reference ? 'Skill reference' : GROUP_LABELS[page.group],
    location: page.url,
    summary: description,
    text: lead.text,
    sections,
  });
  sitemap.push(page.url);

  const canonical = siteUrl + page.url;
  const navCurrent = page.parent || page.url;

  const nav = Object.entries(GROUP_LABELS).map(([group, groupLabel]) => {
    const current = group === page.group;
    const currentValue = page.reference ? 'location' : 'page';
    const links = pages.filter(item => item.group === group && !item.reference)
      .map(item => `<li><a href="${escape(item.url)}"${item.url === navCurrent ? ` aria-current="${currentValue}"` : ''}>${escape(item.label)}</a></li>`)
      .join('');
    const icon = `<svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 20 20"><path d="${GROUP_ICONS[group]}"/></svg>`;
    return `<li class="nav-group"><details${current ? ' open' : ''}><summary class="nav-group-label">${icon}${escape(groupLabel)}</summary><ul>${links}</ul></details></li>`;
  }).join('');

  const crumbs = [`<li><a href="/">Home</a></li>`];
  if (page.reference) {
    const parent = pages.find(item => item.url === page.parent);
    crumbs.push(`<li><a href="/skills/">Skills</a></li>`);
    crumbs.push(`<li><a href="${escape(page.parent)}">${escape(parent ? parent.label : 'Skills')}</a></li>`);
  } else if (page.group === 'skills') {
    if (page.url !== '/skills/') crumbs.push(`<li><a href="/skills/">Skills</a></li>`);
  } else if (page.group === 'labs') {
    if (page.url !== '/labs/') crumbs.push('<li><a href="/labs/">Labs</a></li>');
  } else {
    crumbs.push(`<li><span>${escape(GROUP_LABELS[page.group])}</span></li>`);
  }
  crumbs.push(`<li><span aria-current="page">${escape(page.label)}</span></li>`);

  let pager = '';
  if (page.group === 'skills') {
    if (page.url !== '/skills/') {
      const parent = page.reference ? pages.find(item => item.url === page.parent) : null;
      const href = parent ? parent.url : '/skills/';
      const label = parent ? `Back to ${parent.label}` : 'All security skills';
      pager = `<nav class="page-nav" aria-label="Return navigation"><a class="page-nav-link" href="${escape(href)}"><span aria-hidden="true">←</span>${escape(label)}</a></nav>`;
    }
  } else {
    const siblings = pages.filter(item => item.group === page.group);
    const index = siblings.findIndex(item => item.url === page.url);
    const previous = index > 0 ? siblings[index - 1] : null;
    const next = index >= 0 && index < siblings.length - 1 ? siblings[index + 1] : null;
    pager = (previous || next) ? `<nav class="page-nav" aria-label="Previous and next pages">
        ${previous ? `<a class="page-nav-link" href="${escape(previous.url)}" rel="prev"><span aria-hidden="true">←</span><span><small>Previous</small>${escape(previous.label)}</span></a>` : '<span></span>'}
        ${next ? `<a class="page-nav-link next" href="${escape(next.url)}" rel="next"><span><small>Next</small>${escape(next.label)}</span><span aria-hidden="true">→</span></a>` : ''}
      </nav>` : '';
  }

  const updated = lastUpdated(page.source);
  const editLink = page.source && sourceRevision && page.group !== 'labs'
    ? `<a href="${escape(`${repoUrl}/blob/${sourceRevision}/${page.source}`)}">View source on GitHub <span aria-hidden="true">↗</span></a>`
    : '';
  const footer = (editLink || updated)
    ? `<footer class="guide-footer">${editLink}${updated ? `<span class="updated">Last updated <time datetime="${updated}">${updated}</time></span>` : ''}</footer>`
    : '';

  const tocList = toc.map(({id, title, steps}) => {
    if (!steps?.length) return `<li><a href="#${escape(id)}">${escape(title)}</a></li>`;
    return `<li><details class="guide-workflow"><summary>${escape(title)}</summary><ul class="guide-workflow-links">
      <li><a href="#${escape(id)}">Workflow overview</a></li>
      ${steps.map(step => `<li><a class="guide-workflow-step" href="#${escape(step.id)}">${escape(step.title)}</a></li>`).join('')}
    </ul></details></li>`;
  }).join('');
  const guideJump = toc.length
    ? `<details class="guide-jump"><summary>On this page<span class="guide-jump-section" hidden></span></summary><nav aria-label="On this page"><ul>${tocList}</ul></nav></details>`
    : '';
  const guideTools = `<div class="guide-tools">${guideJump}<button type="button" class="repo-link guide-search" data-search-open aria-haspopup="dialog" hidden>Search</button></div>`;
  const articleContent = content.replace('</h1>', () => `</h1>${guideTools}`);
  const articleClass = page.url === '/labs/' ? ' lab-catalog'
    : page.url === '/skills/' ? ' skill-catalog'
    : page.group === 'skills' ? ' skill-procedure'
    : '';

  const structuredData = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: page.label,
    description,
    url: canonical,
    isPartOf: {'@type': 'WebSite', name: 'Security Toolbox', url: siteUrl + '/'},
  }).replace(/</g, '\\u003c');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="color-scheme" content="light dark">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="description" content="${escape(description)}">
  <title>${escape(page.label)} | Security Toolbox</title>
  <link rel="canonical" href="${escape(canonical)}">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Security Toolbox">
  <meta property="og:title" content="${escape(page.label)} | Security Toolbox">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:url" content="${escape(canonical)}">
  <meta name="twitter:card" content="summary">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <script src="/boot.js"></script>
  <link rel="stylesheet" href="/home.css">
  <link rel="stylesheet" href="/guides.css">
  <script src="/theme.js" defer></script>
  <script src="/search.js" defer></script>
  <script src="/motion.js" defer></script>
  <script src="/code-copy.js" defer></script>
  ${toc.length || env.tables ? '<script src="/guide-navigation.js" defer></script>' : ''}
  <script type="application/ld+json">${structuredData}</script>
</head>
<body id="top">
  <div class="scroll-progress" aria-hidden="true"><span></span></div>
  <a class="skip" href="#main">Skip to content</a>
  <header class="site-header"><div class="wrap header-inner">
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><rect x="1" y="1" width="30" height="30" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 10.5 15 16 9.5 21.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="17.5" y="20.4" width="6.6" height="3" rx="1.5" fill="currentColor"/></svg></span>Security Toolbox</a>
    <div class="header-actions">
      <button type="button" class="repo-link search-trigger" data-search-open aria-haspopup="dialog" hidden>Search</button>
      <button type="button" id="theme-toggle" hidden>Theme</button>
    </div>
    ${mainNav.replace(`href="${page.url}"`, `href="${page.url}" aria-current="page"`)}
  </div></header>
  <div class="wrap guide-layout">
    <aside class="guide-sidebar"><nav aria-label="Guide navigation"><ul class="nav-groups">${nav}</ul></nav></aside>
    <details class="guide-menu"><summary>Guide navigation</summary><nav aria-label="Guide navigation"><ul class="nav-groups">${nav}</ul></nav></details>
    <main id="main" tabindex="-1">
      <nav class="breadcrumb" aria-label="Breadcrumb"><ol>${crumbs.join('')}</ol></nav>
      <article class="guide-content${articleClass}" data-reveal>${articleContent}</article>
      ${footer}
      <a class="guide-top-link" href="#top">Back to top ↑</a>
      ${pager}
    </main>
    ${toc.length ? `<aside class="guide-toc"><nav aria-label="On this page"><strong>On this page</strong><ul>${tocList}</ul></nav></aside>` : ''}
  </div>
  <footer class="site-footer"><div class="wrap footer-inner">
    <a class="brand" href="/"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" focusable="false"><rect x="1" y="1" width="30" height="30" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 10.5 15 16 9.5 21.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><rect x="17.5" y="20.4" width="6.6" height="3" rx="1.5" fill="currentColor"/></svg></span>Security Toolbox</a>
    <div class="footer-links">
      <a href="/start/">Start here</a>
      ${page.group === 'labs' ? '<a href="/labs/">Labs</a>' : `<a href="${repoUrl}">View on GitHub <span aria-hidden="true">↗</span></a>
      <a href="/contributing/">Contribute a guide</a>`}
      <a href="/about/">Security domains</a>
    </div>
  </div></footer>
</body></html>`;

  const output = path.join(target, page.url, 'index.html');
  fs.mkdirSync(path.dirname(output), {recursive: true});
  fs.writeFileSync(output, html);
}

// ------------------------------------------------------------------- artifacts
// Publish only the files needed by the offline exercises.
const labKitPaths = [
  'LICENSE',
  'checks/gke/gke-report.sh',
  'checks/gke/fixtures/cluster-good.json',
  'checks/gke/fixtures/cluster-bad.json',
  'checks/kubernetes/cis-workload-report.sh',
  'checks/kubernetes/fixtures/pods-good.json',
  'checks/kubernetes/fixtures/pods-bad.json',
  'checks/kubernetes/fixtures/bindings-good.json',
  'checks/kubernetes/fixtures/bindings-bad.json',
  'policies/opa/terraform/gcp.rego',
  'policies/opa/terraform/fixtures/plan-good.json',
  'policies/opa/terraform/fixtures/plan-bad.json',
  'labs/artifact-provenance.sh',
  'docs/labs/ai-tool-authorization.md',
  'labs/ai-tool-authorization.py',
  'docs/labs/credential-rotation.md',
  'docs/labs/credential-exposure.md',
  'labs/credential-evidence.py',
  'labs/fixtures/credential-rotation.json',
  'labs/fixtures/credential-exposure.json',
  'labs/ci-identity.mjs',
  'labs/detection-regression.mjs',
  'labs/kubernetes-workload.sh',
  'labs/pod-admission.sh',
  'labs/fixtures/pod-admission/restricted.yaml',
  'labs/fixtures/pod-admission/missing-non-root.yaml',
  'labs/fixtures/ci-identity.json',
  'labs/fixtures/detection-complete.json',
  'labs/fixtures/detection-missing-audit.json',
  'labs/api-authorization.py',
  'labs/response-timeline.py',
  'labs/evidence-custody.py',
  'labs/service-restore.py',
  'labs/trusted-restore-point.py',
  'labs/tls-rotation.py',
  'labs/fixtures/response/complete.json',
  'labs/fixtures/response/degraded.json',
  'labs/fixtures/response/degraded.sha256',
];
execFileSync('tar', ['-czf', path.join(target, 'labs', 'security-toolbox-labs.tar.gz'), ...labKitPaths], {
  cwd: root,
  env: {...process.env, COPYFILE_DISABLE: '1'},
});

const searchDir = path.join(target, 'search');
fs.mkdirSync(searchDir, {recursive: true});
fs.writeFileSync(path.join(searchDir, 'search_index.json'), JSON.stringify({docs: searchItems}));

const sitemapEntries = ['/', ...sitemap].map(url => `  <url><loc>${escape(siteUrl + url)}</loc></url>`).join('\n');
fs.writeFileSync(path.join(target, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`);
