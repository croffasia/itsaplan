'use client';

import { createContext, useContext } from 'react';

// What a node's own menu does, handed to the nodes by the canvas. Null where the viewer
// may not edit, so the nodes show no menu.
export interface WorkflowCanvasActions {
  duplicate: (nodeId: string) => void;
  remove: (nodeId: string) => void;
}

export const WorkflowCanvasActionsContext = createContext<WorkflowCanvasActions | null>(null);

export const useWorkflowCanvasActions = () => useContext(WorkflowCanvasActionsContext);
