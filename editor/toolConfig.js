export const VALID_TOOLS = [
  'select',
  'wall',
  'erase',
  'player',
  'enemy',
  'pickup',
  'upgrade',
  'switch',
  'door',
  'interactable',
  'checkpoint',
  'hazard'
];

export const PAINT_TOOLS = ['wall', 'erase'];

export const PLACEMENT_TOOLS = [
  'player',
  'enemy',
  'pickup',
  'upgrade',
  'switch',
  'door',
  'interactable',
  'checkpoint',
  'hazard'
];

export const ENTITY_PLACEMENT_TOOLS = PLACEMENT_TOOLS.filter((tool) => tool !== 'player');

export const ENTITY_COLLECTION_BY_TYPE = {
  enemy: 'enemies',
  pickup: 'pickups',
  upgrade: 'upgrades',
  switch: 'switches',
  door: 'doors',
  interactable: 'interactables',
  checkpoint: 'checkpoints',
  hazard: 'hazards'
};

export function toolDisplayName(tool) {
  if (tool === 'pickup') return 'Health';
  if (tool === 'hazard') return 'Hazard';
  return `${tool[0].toUpperCase()}${tool.slice(1)}`;
}

export function toolHint(tool) {
  if (tool === 'select') return 'Click an object to select it, then drag to move it.';
  if (PAINT_TOOLS.includes(tool)) {
    return `Click or drag to ${tool === 'wall' ? 'paint walls' : 'erase walls'}.`;
  }
  return `Click the room canvas to place the ${tool}.`;
}

export function toolStatusMessage(tool) {
  if (PLACEMENT_TOOLS.includes(tool)) {
    return `Place ${toolDisplayName(tool)}: click a cell on the room canvas.`;
  }
  return `Active tool: ${tool}.`;
}

export function finishGestureMessage(kind, selectedType, editTool) {
  if (kind === 'move') return `Moved ${selectedType === 'pickup' ? 'health pickup' : selectedType}.`;
  if (editTool === 'erase') return 'Erased level.';
  if (ENTITY_PLACEMENT_TOOLS.includes(editTool)) {
    return `Placed ${editTool === 'pickup' ? 'health pickup' : editTool}.`;
  }
  if (editTool === 'player') return 'Placed player.';
  return 'Edited level.';
}
