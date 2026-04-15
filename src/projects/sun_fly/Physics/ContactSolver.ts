// Legacy compatibility layer.
// The runtime path is moving to NearFieldResponse, but older imports may still use ContactSolver.
export {
    createNearFieldResponseState as createContactSolverState,
    solveNearFieldResponse as solveFieldContact,
} from "./NearFieldResponse";

export type {
    NearFieldResponseConfig as ContactSolverConfig,
    NearFieldResponseState as ContactSolverState,
} from "./NearFieldResponse";
