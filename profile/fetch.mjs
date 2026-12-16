// Reads public GitHub data for the profile cards and saves it to profile/data/github.json.
// Needs GITHUB_TOKEN. Without one it prints a message and exits cleanly (render.mjs then uses sample data).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(await readFile(join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: no GITHUB_TOKEN set, skipping. The cards will use sample data.');
  process.exit(0);
}

const query = `
query ($login: String!, $cursor: String) {
  user(login: $login) {
    login
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      restrictedContributionsCount
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date contributionCount } }
      }
    }
    repositories(first: 100, after: $cursor, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      pageInfo { hasNextPage endCursor }
      nodes {
        name
        stargazerCount
        pushedAt
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

async function gql(variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}: ${await res.text()}`);
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data.user;
}

let user;
let cursor = null;
const repos = [];
do {
  user = await gql({ login: config.username, cursor });
  repos.push(...user.repositories.nodes);
  cursor = user.repositories.pageInfo.hasNextPage ? user.repositories.pageInfo.endCursor : null;
} while (cursor);

const languages = {};
for (const repo of repos) {
  for (const { size, node } of repo.languages.edges) {
    languages[node.name] ??= { size: 0, color: node.color };
    languages[node.name].size += size;
  }
}

// The year view only covers the last 12 months: add up commits for every year since the account was created.
const yearsQuery = `query ($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) { contributionsCollection(from: $from, to: $to) { totalCommitContributions restrictedContributionsCount } }
}`;
let allTimeCommits = 0;
const now = new Date();
for (let y = new Date(user.createdAt).getUTCFullYear(); y <= now.getUTCFullYear(); y++) {
  const from = new Date(Date.UTC(y, 0, 1)).toISOString();
  const to = y === now.getUTCFullYear() ? now.toISOString() : new Date(Date.UTC(y, 11, 31, 23, 59, 59)).toISOString();
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query: yearsQuery, variables: { login: config.username, from, to } }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const c = json.data.user.contributionsCollection;
  allTimeCommits += c.totalCommitContributions + c.restrictedContributionsCount;
}

const cc = user.contributionsCollection;
const data = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  stats: {
    commits: allTimeCommits,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: repos.reduce((n, r) => n + r.stargazerCount, 0),
    repos: user.repositories.totalCount,
    followers: user.followers.totalCount,
  },
  languages,
  repos: Object.fromEntries(repos.map((r) => [r.name.toLowerCase(), { stars: r.stargazerCount, pushedAt: r.pushedAt }])),
  calendar: {
    total: cc.contributionCalendar.totalContributions,
    days: cc.contributionCalendar.weeks.flatMap((w) => w.contributionDays).map((d) => ({ date: d.date, count: d.contributionCount })),
  },
};

await mkdir(join(here, 'data'), { recursive: true });
await writeFile(join(here, 'data', 'github.json'), JSON.stringify(data, null, 2));
console.log(`fetch: saved data for ${data.login}: ${data.calendar.total} contributions, ${data.stats.repos} repos.`);
