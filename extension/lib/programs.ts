import { SYSTEM_PROGRAMS, loaderId } from "@bombyx/sdk";

export const LOADER_PROGRAM_ID = loaderId().toLowerCase();

const programs = new Map([
  [SYSTEM_PROGRAMS.brc1, "System: BRC-1"],
  [SYSTEM_PROGRAMS.multisig, "System: Multisig"],
  [SYSTEM_PROGRAMS.escrow, "System: Escrow"],
  [SYSTEM_PROGRAMS.airdrop, "System: Airdrop"],
  [SYSTEM_PROGRAMS.wbomx, "System: WBOMX"],
  [LOADER_PROGRAM_ID, "System: Program Loader"],
]);

export function systemProgram(id?: string) {
  return typeof id === "string" ? programs.get(id.toLowerCase()) : undefined;
}

export function isLoaderProgram(id?: string) {
  return typeof id === "string" && id.toLowerCase() === LOADER_PROGRAM_ID;
}
