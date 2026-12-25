import { SYSTEM_PROGRAMS } from "@bombyx/sdk";

const programs = new Map([
  [SYSTEM_PROGRAMS.brc1, "System: BRC-1"],
  [SYSTEM_PROGRAMS.multisig, "System: Multisig"],
  [SYSTEM_PROGRAMS.escrow, "System: Escrow"],
  [SYSTEM_PROGRAMS.airdrop, "System: Airdrop"],
  [SYSTEM_PROGRAMS.wbomx, "System: WBOMX"],
]);

export function systemProgram(id?: string) {
  return typeof id === "string" ? programs.get(id.toLowerCase()) : undefined;
}
