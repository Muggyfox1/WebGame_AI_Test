export function buildRoomGraph(project, currentSceneId) {
  const rooms = project.scenes.map((scene, index) => ({
    id: scene.id,
    name: scene.name,
    index,
    isStart: scene.id === project.startSceneId,
    isCurrent: scene.id === currentSceneId,
    entryPoints: scene.entryPoints || []
  }));
  const edges = [];

  project.scenes.forEach((scene) => {
    (scene.level.entities?.doors || []).forEach((door) => {
      const destination = project.scenes.find((candidate) => candidate.id === door.targetSceneId);
      if (!destination) return;
      const entryPoint = destination.entryPoints?.find((candidate) => candidate.id === door.targetEntryPointId);
      edges.push({
        source: scene.id,
        target: destination.id,
        type: 'door',
        connectionId: door.id,
        connectionLabel: door.name || door.id,
        label: `${door.name || door.id} → ${entryPoint?.name || door.targetEntryPointId}`
      });
    });
    (scene.transitions || []).forEach((transition) => {
      const destination = project.scenes.find((candidate) => candidate.id === transition.action.sceneId);
      if (!destination) return;
      const entryPoint = destination.entryPoints?.find((candidate) => candidate.id === transition.action.entryPointId);
      edges.push({
        source: scene.id,
        target: destination.id,
        type: 'transition',
        connectionId: transition.id,
        connectionLabel: transition.id,
        label: `Goal → ${entryPoint?.name || transition.action.entryPointId}`
      });
    });
  });

  return { rooms, edges };
}

export function layoutRoomGraph(rooms, savedPositions = new Map()) {
  const columns = Math.min(3, Math.max(1, rooms.length));
  const columnGap = 285;
  const rowGap = 175;
  const nodeWidth = 230;
  const nodeHeight = 120;
  const margin = 35;
  const positions = new Map(rooms.map((room) => {
    const saved = savedPositions.get(room.id);
    return [room.id, saved
      ? { x: Math.max(margin, saved.x), y: Math.max(margin, saved.y) }
      : {
        x: margin + (room.index % columns) * columnGap,
        y: margin + Math.floor(room.index / columns) * rowGap
      }];
  }));
  const width = Math.max(
    margin * 2 + columns * columnGap,
    ...[...positions.values()].map(({ x }) => x + nodeWidth + margin)
  );
  const height = Math.max(
    margin * 2 + Math.ceil(rooms.length / columns) * rowGap,
    ...[...positions.values()].map(({ y }) => y + nodeHeight + margin)
  );
  return { positions, width, height, nodeWidth, nodeHeight };
}
