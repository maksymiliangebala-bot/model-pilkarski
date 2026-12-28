// Bet builder (src/betmodel/builder.py): the chance that several picks of one match come in together, players too.
// Functions have the names they have in Python. A score matrix is a flat array: home goals * 11 + away goals.

import { handicap, mask, matrices, points } from "./engine.js";

export const KINDS = { shots: 5, target: 1, goals: 2, assists: 1, points: 1 }; // and the highest number on offer
export const COUNTED = ["shots", "target"]; // only where somebody counts them
export const MOST = 8; // picks of one match
const N = 11,
  POINTS = 7,
  SIZE = 15,
  FEWER = 0.037,
  SPREAD = Math.sqrt(Math.log(1.062)),
  DAYS = [-1, 0, 1].map(k => Math.exp(SPREAD * Math.sqrt(3) * k - SPREAD ** 2 / 2)),
  BOTH = [
    [0, 1, 1],
    [1, 6, 1],
    [1, 1, 0],
  ].map(r => r.map(x => x / 12));
const sum = x => x.reduce((a, b) => a + b, 0),
  DAY = BOTH.map(sum),
  FACT = [1];
for (let k = 1; k < N; k++) FACT[k] = FACT[k - 1] * k;
const comb = (n, k) => (k > n ? 0 : FACT[n] / FACT[k] / FACT[n - k]);
const dot = (m, x) => {
  let s = 0;
  for (let k = 0; k < m.length; k++) s += m[k] * x[k];
  return s;
};

// [kind, how many or more, id of the player], or null for a pick about the score
export const playerPick = pick => {
  const m = /^(shots|target|goals|assists|points)_([1-9])@(.+)$/.exec(pick);
  return m && [m[1], +m[2], m[3]];
};
// Other shots of a team with these expected goals for and against (features/shooters.py)
const expected = (mine, theirs, home) =>
  Math.exp(2.3165 + 0.48 * Math.log(mine) - 0.1 * Math.log(theirs) + 0.068 * home);

// P(0), ..., P(n - 1) other shots of a player who should take `mean`
function counts(n, mean) {
  const out = [];
  let p = (SIZE / (SIZE + mean)) ** SIZE;
  for (let k = 0; k < n; k++) {
    out.push(p);
    p *= (((SIZE + k) / (k + 1)) * mean) / (SIZE + mean);
  }
  return out;
}
// P(at least `shots` other shots, at least `target` of them on target), if `part` of them is on target
function others(shots, target, mean, part) {
  if (shots <= Math.max(target, 0)) return 1 - sum(counts(Math.max(target, 0), mean * part));
  const few = counts(shots, mean);
  let out = 1 - sum(few);
  if (target > 0) {
    out -= sum(counts(target, mean * part));
    few.forEach((p, n) => {
      for (let k = 0; k < Math.min(n + 1, target); k++) out += p * comb(n, k) * part ** k * (1 - part) ** (n - k);
    });
  }
  return out;
}
const powers = (x, top) => {
  const out = [1];
  for (let k = 1; k <= top; k++) out.push((out[k - 1] * x) / k);
  return out;
};
// The goals of one more player: sums over all ways to split a number of goals
const add = (a, b) =>
  a.map((_, n) => {
    let s = 0;
    for (let g = 0; g <= n; g++) s += b[g] * a[n - g];
    return s;
  });

// P(these picks of halves come in | final score), and the same for each of them alone next to its scores
function halves(slip, share) {
  const b = (n, k) => comb(n, k) * share ** k * (1 - share) ** (n - k);
  const given = (first, second) => {
    const out = new Float64Array(N * N);
    for (let h = 0; h < N; h++)
      for (let a = 0; a < N; a++)
        for (let i = 0; i <= h; i++)
          for (let j = 0; j <= a; j++)
            if (first[i * N + j] && second[(h - i) * N + a - j]) out[h * N + a] += b(h, i) * b(a, j);
    return out;
  };
  const every = new Uint8Array(N * N).fill(1),
    of = t => slip.filter(p => p.startsWith(t)).map(p => [p, mask(p)]),
    both = x => every.map((_, k) => (x.every(([, m]) => m[k]) ? 1 : 0)),
    [one, two] = [of("h1_"), of("h2_")];
  return {
    joint: given(both(one), both(two)),
    alone: [...one.map(([p, m]) => [p, given(m, every), m]), ...two.map(([p, m]) => [p, given(every, m), m])],
  };
}
function wins(pick) {
  if (!pick.startsWith("AH_")) return mask(pick);
  const [side, line] = handicap(pick),
    s = side === "H" ? 1 : -1;
  if (Math.abs(line % 1) !== 0.5)
    throw new Error("Handicapu, przy którym stawka może wrócić, nie da się połączyć z innymi typami.");
  return Uint8Array.from({ length: N * N }, (_, k) => (s * (Math.floor(k / N) - (k % N)) + line > 0 ? 1 : 0));
}

// m: a match of engine.judge with `people` (players, with rates) and `shots` (levels of both teams or null)
export class Match {
  constructor(m) {
    this.share = m.first_half;
    this.m = matrices(...m.final, m.first_half, m.error, m.wider);
    this.players = new Map(
      m.people.filter(p => p.rates).map(p => [p.id, { side: p.side === "home" ? 0 : 1, ...p.rates }]),
    );
    const line = (x, k, n) => {
      let s = 0;
      for (let j = 0; j < N; j++) s += k ? x[j * N + n] : x[n * N + j];
      return s;
    };
    this.goals = [0, 1].map(k => this.m.full.map(x => Array.from({ length: N }, (_, n) => line(x, k, n))));
    this.shots = null;
    if (m.shots) {
      const at = points(...m.final, m.error, m.wider),
        less = Array.from({ length: N }, (_, n) => Math.exp(-FEWER * n));
      this.shots = [0, 1].map(k =>
        at.map((r, q) => {
          const all = (m.shots[k] * expected(r[k], r[1 - k], k ? 0 : 1)) / dot(this.goals[k][q], less);
          return less.map(x => all * x);
        }),
      );
    }
  }

  // The chance of every pick on this player alone (table() in Python, without the errors)
  alone(id) {
    const r = this.players.get(id),
      of = this.goals[r.side][0],
      goal = Math.min(r.goal, 0.9),
      assist = Math.min(r.assist, 0.9),
      out = {};
    const scored = of.map((_, h) =>
      Array.from({ length: h + 1 }, (_, g) => comb(h, g) * goal ** g * (1 - goal) ** (h - g)),
    );
    for (const kind of this.shots ? COUNTED : []) {
      const few = of.map((_, h) => {
        const x = Array(KINDS[kind]).fill(0); // at most 0, 1, ... others
        DAYS.forEach((d, z) => {
          const mean = r.shots * this.shots[r.side][0][h] * d * (kind === "target" ? r.target : 1);
          let all = 0;
          counts(KINDS[kind], mean).forEach((p, n) => (x[n] += DAY[z] * (all += p)));
        });
        return x;
      });
      for (let n = 1; n <= KINDS[kind]; n++) {
        let miss = 0;
        of.forEach((p, h) => {
          for (let g = 0; g < Math.min(n, h + 1); g++) miss += p * scored[h][g] * few[h][n - 1 - g];
        });
        out[`${kind}_${n}`] = 1 - miss;
      }
    }
    for (let n = 1; n <= KINDS.goals; n++)
      out[`goals_${n}`] = 1 - sum(of.map((p, h) => p * sum(scored[h].slice(0, n))));
    out.assists_1 = 1 - sum(of.map((p, h) => p * (1 - assist) ** h));
    out.points_1 = 1 - sum(of.map((p, h) => p * Math.max(1 - goal - assist, 0) ** h));
    return out;
  }

  // P(the players of one side reach what they need | point, goals of the team, kind of day), see _team() in Python
  team(side, need, at, wrong) {
    const who = [...need.keys()].filter(p => this.players.get(p).side === side);
    if (!who.length) return null; // nothing is asked of this side
    const r = who.map(p => this.players.get(p)),
      n = who.map(p => need.get(p)),
      some = who.map((_, i) => i).filter(i => n[i].assists || n[i].points);
    return at.map((point, q) => {
      const share = c => r.map((x, i) => Math.min(x[c] * Math.exp(wrong(who[i], "goals", q)), 0.9 / who.length)),
        goal = share("goal"),
        passes = share("assist").map((a, i) => a / (1 - goal[i])), // chance to assist a goal of somebody else
        rest = 1 - sum(goal);
      return Array.from({ length: N }, (_, h) =>
        DAYS.map(d => {
          const enough = r.map((x, i) => {
            const mean = this.shots
              ? this.shots[side][point][h] * d * x.shots * Math.exp(wrong(who[i], "shots", q))
              : 0;
            return Array.from({ length: h + 1 }, (_, g) =>
              g >= n[i].goals ? others(n[i].shots - g, n[i].target - g, mean, x.target) : 0,
            );
          });
          let all = 0;
          for (let s = 0; s < 2 ** some.length; s++) {
            const idle = some.filter((_, b) => (s >> b) & 1); // those without an assist
            let state = powers(Math.max(rest * (1 - sum(idle.map(i => passes[i]))), 0), h);
            for (let i = 0; i < who.length; i++) {
              const free = Math.max(1 - sum(idle.filter(j => j !== i).map(j => passes[j])), 0),
                sign = idle.includes(i) ? g => (g >= 1 && !n[i].assists ? 0 : -1) : () => 1;
              state = add(
                state,
                powers(goal[i] * free, h).map((v, g) => v * enough[i][g] * sign(g)),
              );
            }
            all += state[h];
          }
          return all * FACT[h];
        }),
      );
    });
  }

  // P(all picks come in) at the centre and at both sides of every error
  chance(slip) {
    const need = new Map();
    for (const pick of slip) {
      const x = playerPick(pick);
      if (!x) continue;
      const [kind, n, id] = x;
      if (!this.players.has(id)) throw new Error("Tego zawodnika nie ma już w przewidywanym składzie.");
      if (COUNTED.includes(kind) && !this.shots) throw new Error("Dla tej ligi nie ma danych o strzałach zawodników.");
      if (!need.has(id)) need.set(id, { shots: 0, target: 0, goals: 0, assists: 0, points: 0 });
      need.get(id)[kind] = Math.max(need.get(id)[kind], n);
    }
    const half = slip.filter(p => /^h[12]_/.test(p)),
      score = new Float64Array(N * N).fill(1),
      ids = [...need.keys()],
      at = [...Array(POINTS).keys(), ...Array(4 * ids.length).fill(0)],
      scale = Array(POINTS).fill(1);
    for (const p of slip) if (!playerPick(p) && !half.includes(p)) wins(p).forEach((x, k) => (score[k] *= x));
    if (half.length) {
      // the two ways to a single half differ a little: the one of the match card counts
      const { joint, alone } = halves(half, this.share);
      joint.forEach((x, k) => (score[k] *= x));
      for (const [p, thin, m] of alone) {
        const own = p.startsWith("h1_") ? this.m.h1 : this.m.h2;
        for (let q = 0; q < POINTS; q++) scale[q] *= dot(own[q], m) / dot(this.m.full[q], thin);
      }
    }
    const full = at.map(q => this.m.full[q].map((p, k) => p * score[k] * scale[q]));
    if (!ids.length) return full.map(sum);
    const wrong = (id, kind, q) => {
      const first = POINTS + 4 * ids.indexOf(id) + (kind === "goals" ? 2 : 0),
        sd = this.players.get(id)["sd_" + kind];
      return q === first ? sd : q === first + 1 ? -sd : 0;
    };
    const [home, away] = [0, 1].map(k => this.team(k, need, at, wrong));
    return full.map((x, q) => {
      let all = 0;
      for (let h = 0; h < N; h++)
        for (let a = 0; a < N; a++) {
          const p = x[h * N + a];
          if (!p) continue;
          let both = 0;
          for (let y = 0; y < 3; y++)
            for (let z = 0; z < 3; z++) both += BOTH[y][z] * (home ? home[q][h][y] : 1) * (away ? away[q][a][z] : 1);
          all += p * both;
        }
      return Math.max(all, 0); // what cannot happen may come out a hair below zero
    });
  }
}
