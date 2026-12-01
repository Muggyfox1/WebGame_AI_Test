import { buildRoomGraph, layoutRoomGraph } from './worldGraph.js';

export function renderWorldGraph() {
    const svg = document.getElementById('world-graph');
    if (!svg || !this.currentProject) return;
    const namespace = 'http://www.w3.org/2000/svg';
    const createSvgElement = (tag, attributes = {}) => {
      const element = document.createElementNS(namespace, tag);
      Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, String(value)));
      return element;
    };
    const graph = buildRoomGraph(this.getProjectData(), this.currentSceneId);
    const selectedConnectionKey = this.selectedConnection
      ? `${this.selectedConnection.type}:${this.selectedConnection.source}:${this.selectedConnection.connectionId}`
      : '';
    const { positions, width, height, nodeWidth, nodeHeight } = layoutRoomGraph(graph.rooms, this.graphPositions);
    this.graphLayoutSize = { width, height };
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));

    const defs = createSvgElement('defs');
    [['door', '#52d6bd'], ['transition', '#e8ad56']].forEach(([type, color]) => {
      const marker = createSvgElement('marker', {
        id: `world-graph-arrow-${type}`,
        viewBox: '0 0 10 10',
        refX: '8',
        refY: '5',
        markerWidth: '7',
        markerHeight: '7',
        orient: 'auto-start-reverse'
      });
      marker.append(createSvgElement('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color }));
      defs.append(marker);
    });
    svg.append(defs);

    const parallelCounts = new Map();
    graph.edges.forEach((edge) => {
      const key = `${edge.source}\u0000${edge.target}`;
      parallelCounts.set(key, (parallelCounts.get(key) || 0) + 1);
    });
    const parallelIndices = new Map();
    const edgesGroup = createSvgElement('g', { class: 'world-graph-edges' });
    graph.edges.forEach((edge, index) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return;
      const pairKey = `${edge.source}\u0000${edge.target}`;
      const parallelIndex = parallelIndices.get(pairKey) || 0;
      parallelIndices.set(pairKey, parallelIndex + 1);
      const offset = (parallelIndex - (parallelCounts.get(pairKey) - 1) / 2) * 22;
      const sourceCenterX = source.x + nodeWidth / 2;
      const targetCenterX = target.x + nodeWidth / 2;
      const sourceCenterY = source.y + nodeHeight / 2;
      const targetCenterY = target.y + nodeHeight / 2;
      let start;
      let end;
      let controlOffset;
      if (source.x !== target.x) {
        const direction = targetCenterX > sourceCenterX ? 1 : -1;
        start = { x: sourceCenterX + direction * nodeWidth / 2, y: sourceCenterY };
        end = { x: targetCenterX - direction * nodeWidth / 2, y: targetCenterY };
        controlOffset = Math.max(55, Math.abs(end.x - start.x) * 0.42);
        const connectionKey = `${edge.type}:${edge.source}:${edge.connectionId}`;
        const path = createSvgElement('path', {
          d: `M ${start.x} ${start.y} C ${start.x + direction * controlOffset} ${start.y + offset}, ${end.x - direction * controlOffset} ${end.y + offset}, ${end.x} ${end.y}`,
          class: `graph-edge graph-edge-${edge.type}${connectionKey === selectedConnectionKey ? ' selected' : ''}`,
          'marker-end': `url(#world-graph-arrow-${edge.type})`,
          role: 'button',
          tabindex: '0',
          'aria-label': `Select ${edge.type} connection ${edge.label}`
        });
        path.addEventListener('click', () => this.selectGraphConnection(edge));
        path.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            this.selectGraphConnection(edge);
          }
        });
        edgesGroup.append(path);
        const label = createSvgElement('text', {
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2 + offset - 9 - (index % 2) * 13,
          class: 'graph-edge-label',
          'text-anchor': 'middle'
        });
        label.textContent = edge.label;
        edgesGroup.append(label);
      } else {
        const direction = targetCenterY > sourceCenterY ? 1 : -1;
        start = { x: sourceCenterX, y: sourceCenterY + direction * nodeHeight / 2 };
        end = { x: targetCenterX, y: targetCenterY - direction * nodeHeight / 2 };
        const side = parallelIndex % 2 ? 1 : -1;
        const bend = 70 + (index % 3) * 24;
        const connectionKey = `${edge.type}:${edge.source}:${edge.connectionId}`;
        const path = createSvgElement('path', {
          d: `M ${start.x} ${start.y} C ${start.x + side * (bend + offset)} ${start.y + direction * 30}, ${end.x + side * (bend + offset)} ${end.y - direction * 30}, ${end.x} ${end.y}`,
          class: `graph-edge graph-edge-${edge.type}${connectionKey === selectedConnectionKey ? ' selected' : ''}`,
          'marker-end': `url(#world-graph-arrow-${edge.type})`,
          role: 'button',
          tabindex: '0',
          'aria-label': `Select ${edge.type} connection ${edge.label}`
        });
        path.addEventListener('click', () => this.selectGraphConnection(edge));
        path.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            this.selectGraphConnection(edge);
          }
        });
        edgesGroup.append(path);
        const label = createSvgElement('text', {
          x: sourceCenterX + side * (bend + offset + 6),
          y: (start.y + end.y) / 2,
          class: 'graph-edge-label',
          'text-anchor': side > 0 ? 'start' : 'end'
        });
        label.textContent = edge.label;
        edgesGroup.append(label);
      }
    });
    svg.append(edgesGroup);

    const roomsGroup = createSvgElement('g', { class: 'world-graph-rooms' });
    graph.rooms.forEach((room) => {
      const position = positions.get(room.id);
      const group = createSvgElement('g', {
        class: `graph-room${room.isCurrent ? ' current' : ''}${room.isStart ? ' start' : ''}`,
        role: 'button',
        tabindex: '0',
        'aria-label': `Edit room ${room.name}${room.isStart ? ', world start' : ''}${room.isCurrent ? ', currently open' : ''}`
      });
      group.append(createSvgElement('rect', {
        x: position.x,
        y: position.y,
        width: nodeWidth,
        height: nodeHeight,
        rx: '10',
        class: 'graph-room-card'
      }));
      const title = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 26,
        class: 'graph-room-title'
      });
      title.textContent = room.name;
      group.append(title);
      const badges = [
        room.isStart ? 'WORLD START' : '',
        room.isCurrent ? 'CURRENT ROOM' : ''
      ].filter(Boolean).join(' · ');
      const meta = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 48,
        class: 'graph-room-meta'
      });
      meta.textContent = badges || room.id;
      group.append(meta);
      const entryLabel = room.entryPoints.map((entryPoint) => entryPoint.name || entryPoint.id).join(' · ');
      const entries = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 72,
        class: 'graph-room-entries'
      });
      entries.textContent = entryLabel || 'No entry points';
      group.append(entries);
      const id = createSvgElement('text', {
        x: position.x + 14,
        y: position.y + 98,
        class: 'graph-room-id'
      });
      id.textContent = room.id;
      group.append(id);
      const openRoom = () => {
        if (Date.now() < this.graphSuppressClickUntil) return;
        this.switchScene(room.id);
        this.showWorkspace('scene');
      };
      group.addEventListener('click', openRoom);
      group.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const svgRect = svg.getBoundingClientRect();
        if (!svgRect.width || !svgRect.height) return;
        event.preventDefault();
        event.stopPropagation();
        svg.setPointerCapture?.(event.pointerId);
        this.graphDrag = {
          sceneId: room.id,
          pointerId: event.pointerId,
          startClientX: event.clientX,
          startClientY: event.clientY,
          startX: position.x,
          startY: position.y,
          scaleX: this.graphLayoutSize.width / svgRect.width,
          scaleY: this.graphLayoutSize.height / svgRect.height,
          moved: false
        };
      });
      group.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openRoom();
        }
      });
      roomsGroup.append(group);
    });
    svg.append(roomsGroup);
  }


export function handleGraphPointerMove(event) {
    const drag = this.graphDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const svg = document.getElementById('world-graph');
    const rect = svg?.getBoundingClientRect();
    if (!svg || !rect?.width || !rect.height) return;
    const deltaX = (event.clientX - drag.startClientX) * drag.scaleX;
    const deltaY = (event.clientY - drag.startClientY) * drag.scaleY;
    if (!drag.moved && Math.hypot(deltaX, deltaY) < 5) return;
    drag.moved = true;
    this.graphPositions.set(drag.sceneId, {
      x: Math.max(35, drag.startX + deltaX),
      y: Math.max(35, drag.startY + deltaY)
    });
    this.graphSuppressClickUntil = Date.now() + 100;
    this.renderWorldGraph();
  }


export function finishGraphDrag(event) {
    if (!this.graphDrag || (event && event.pointerId !== this.graphDrag.pointerId)) return;
    if (this.graphDrag.moved) this.graphSuppressClickUntil = Date.now() + 100;
    this.graphDrag = null;
  }

