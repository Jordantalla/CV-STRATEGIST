export { expect, fixture, section, test } from "../support/fixtures";
export { bytes, fakeExperience, fakeProject, IpcError } from "../support/mockBackend";
import { IpcError, type Payload } from "../support/mockBackend";

/** Gestionnaire de commande qui échoue toujours avec cette erreur. */
export const IpcErrorFor = (payload: Payload) => () => {
  throw new IpcError(payload);
};
