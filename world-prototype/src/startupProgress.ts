import type {StartupTransfers} from "./startupTransfers.ts";

export const startupTasks = [
  ["engine", "WebGPU i osvjetljenje", 6],
  ["plan", "Plan ostrva", 5],
  ["models", "Modeli i fasade zgrada", 12],
  ["sectors", "Zone terena i ulica", 32],
  ["soil", "Teksture i podloga terena", 5],
  ["world", "Kolizije, obala i voda", 5],
  ["traffic", "Vozila i saobraćaj", 6],
  ["pedestrians", "Pešaci, garderoba i animacije", 3],
  ["pavement", "Teren, ulice i voda na GPU-u", 12],
  ["city", "Zgrade i refleksije na GPU-u", 7],
  ["plants", "Vegetacija i završna priprema", 7],
] as const;

export type StartupTask = typeof startupTasks[number][0];
export interface StartupUpdate {
  task: StartupTask;
  detail?: string;
  loaded?: number;
  total?: number;
  bytes?: number;
  transfers?:StartupTransfers;
  done?: boolean;
}
export type StartupReporter = (update:StartupUpdate)=>void;

const breakdownSeconds=new Intl.NumberFormat("sr-Latn",{minimumFractionDigits:1,maximumFractionDigits:1});

export function startupBreakdown(parts:Record<string,number>){
  return Object.entries(parts).map(([label,ms])=>`${label} ${breakdownSeconds.format(ms/1000)} s`).join(" · ");
}

export function publishStartup(update:StartupUpdate){
  document.dispatchEvent(new CustomEvent("obala-startup-progress",{detail:update}));
}

export function taskPercent(update:StartupUpdate){
  if(update.done)return 100;
  if(update.loaded===undefined||!update.total)return undefined;
  return Math.min(99,Math.floor(100*update.loaded/update.total));
}
