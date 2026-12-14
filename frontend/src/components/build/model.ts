export type Kind =
  | "domain"
  | "url"
  | "org"
  | "registrar"
  | "ip"
  | "location"
  | "dns"
  | "person"
  | "email"
  | "phone"
  | "document";

export type BoardNode = {
  id: string;
  kind: Kind | "text";
  label: string;
  extras: string[];
  x: number;
  y: number;
};

export type BoardEdge = {
  id: string;
  from: string;
  to: string;
};

export type BoardCase = {
  id: string;
  name: string;
  nodes: BoardNode[];
  edges: BoardEdge[];
};

export const KINDS: { id: Kind; label: string; hint: string }[] = [
  { id: "domain", label: "Домен", hint: "domain:" },
  { id: "url", label: "URL", hint: "url:" },
  { id: "org", label: "Организация", hint: "org:" },
  { id: "registrar", label: "Регистратор", hint: "registrar:" },
  { id: "ip", label: "IP", hint: "ip:" },
  { id: "location", label: "Локация", hint: "location:" },
  { id: "dns", label: "DNS", hint: "dns:" },
  { id: "person", label: "Человек", hint: "person:" },
  { id: "email", label: "Email", hint: "email:" },
  { id: "phone", label: "Телефон", hint: "phone:" },
  { id: "document", label: "Документ", hint: "doc:" },
];

export function kindPrefix(kind: BoardNode["kind"]) {
  if (kind === "text") return "";
  return KINDS.find((k) => k.id === kind)?.hint ?? `${kind}:`;
}

function nid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function demoCase(): BoardCase {
  const domain = nid("n");
  const url = nid("n");
  const org = nid("n");
  const reg = nid("n");
  const ip = nid("n");
  const loc = nid("n");
  const dns = nid("n");
  const note = nid("n");
  return {
    id: "case-demo",
    name: "github.com",
    nodes: [
      {
        id: note,
        kind: "text",
        label: "Build: двойной клик по пустой доске — карточка или текст.",
        extras: [],
        x: 248,
        y: 8,
      },
      { id: domain, kind: "domain", label: "github.com", extras: [], x: 248, y: 148 },
      { id: url, kind: "url", label: "https://github.com", extras: [], x: 8, y: 28 },
      {
        id: org,
        kind: "org",
        label: "GitHub, Inc.",
        extras: ["San Francisco, CA"],
        x: 8,
        y: 220,
      },
      { id: reg, kind: "registrar", label: "MarkMonitor Inc.", extras: [], x: 8, y: 420 },
      { id: ip, kind: "ip", label: "140.82.112.4", extras: ["AS36459"], x: 488, y: 28 },
      { id: loc, kind: "location", label: "San Francisco, US", extras: [], x: 488, y: 250 },
      {
        id: dns,
        kind: "dns",
        label: "github.com",
        extras: ["A 140.82.112.4", "AAAA 2606:50c0:8000::154", "NS ns-*.awsdns"],
        x: 248,
        y: 360,
      },
    ],
    edges: [
      { id: nid("e"), from: domain, to: url },
      { id: nid("e"), from: domain, to: org },
      { id: nid("e"), from: org, to: reg },
      { id: nid("e"), from: domain, to: ip },
      { id: nid("e"), from: ip, to: loc },
      { id: nid("e"), from: domain, to: dns },
    ],
  };
}

export function emptyCase(name: string): BoardCase {
  return {
    id: nid("case"),
    name,
    nodes: [
      {
        id: nid("n"),
        kind: "text",
        label: "Двойной клик — добавить карточку или текст.",
        extras: [],
        x: 220,
        y: 160,
      },
    ],
    edges: [],
  };
}

export const STORAGE_KEY = "argus-build-v3";
