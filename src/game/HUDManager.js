import { FOREST_TRAILS } from '../world/WorldBuilder.js';

export class HUDManager {
  constructor() {
    this.hud = document.getElementById('hud');
    this.damageVignette = document.getElementById('damage-vignette');
    this.crosshair = document.getElementById('crosshair');
    this.objectiveText = document.getElementById('objective-text');
    this.subObjectiveText = document.getElementById('sub-objective-text');
    this.scoreValue = document.getElementById('score-value');
    this.zoneName = document.getElementById('zone-name');
    this.zoneCoords = document.getElementById('zone-coords');

    this.healthFill = document.getElementById('health-fill');
    this.healthValue = document.getElementById('health-value');
    this.staminaFill = document.getElementById('stamina-fill');
    this.staminaValue = document.getElementById('stamina-value');
    this.noiseFill = document.getElementById('noise-fill');
    this.stanceLabel = document.getElementById('stance-label');
    this.rocksValue = document.getElementById('rocks-value');
    this.slotEls = Array.from(document.querySelectorAll('#inventory-bar .inv-slot'));
    this.backpackGrid = document.getElementById('backpack-grid');
    this.modalHotbarGrid = document.getElementById('modal-hotbar-grid');

    this.hiddenBadge = document.getElementById('hidden-badge');
    this.alertBadge = document.getElementById('alert-badge');
    this.detectionWrap = document.getElementById('detection-bar-wrap');
    this.detectionFill = document.getElementById('detection-bar-fill');

    this.interactPrompt = document.getElementById('interact-prompt');
    this.interactText = document.getElementById('interact-text');
    this.storyToast = document.getElementById('story-toast');

    this.friendPanel = document.getElementById('friend-status-panel');
    this.friendHealthFill = document.getElementById('friend-health-fill');
    this.friendStateText = document.getElementById('friend-state-text');

    this.minimapCanvas = document.getElementById('minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.phoneDevice = document.getElementById('phone-device');
    this.phoneZone = document.getElementById('phone-zone');
    this.phoneTime = document.getElementById('phone-time');
    this.phoneOpen = false;
    this.lastMinimapArgs = null;
    this.exploredCells = new Set();
    this.toastTimer = 0;
    this.minimapTimer = 0;
  }

  setPhoneOpen(open) {
    const next = Boolean(open);
    if (this.phoneOpen === next) return;
    this.phoneOpen = next;
    this.phoneDevice?.classList.toggle('open', next);
    if (next) {
      if (this.phoneTime) {
        const now = new Date();
        this.phoneTime.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      }
      this.minimapTimer = 0;
      if (this.lastMinimapArgs) {
        this.drawMinimap(this.lastMinimapArgs);
      }
    }
  }

  resetFog() {
    this.exploredCells.clear();
    this.minimapTimer = 0;
  }

  setPlayingVisible(visible) {
    this.hud.classList.toggle('hidden', !visible);
    this.crosshair.classList.toggle('hidden', !visible);
    if (!visible) this.setPhoneOpen(false);
  }

  showToast(message, duration = 4.5) {
    this.storyToast.textContent = message;
    this.storyToast.classList.remove('hidden');
    this.toastTimer = duration;
  }

  setInteractPrompt(text) {
    if (!text) {
      this.interactPrompt.classList.add('hidden');
    } else {
      this.interactText.textContent = text;
      this.interactPrompt.classList.remove('hidden');
    }
  }

  getZoneName(pos) {
    if (pos.z > 272) return 'Carretera (Carro / Salida)';
    if (pos.z > 44) return 'Bosque de Villagorgona';
    if (pos.z > 32) return 'Entrada de Villagorgona';
    if (pos.x < -38 && pos.z > -65) return 'Sector Oeste — Chozas de Curación';
    if (pos.x > 38 && pos.z > -65) return 'Sector Este — Almacén Tribal';
    if (pos.z < -85 && pos.x < -5) return 'Ranchón de la Mujer (Jefa)';
    if (pos.z < -68 && pos.x >= -5) return 'Altar Norte del Bosque';
    return 'Plaza Central de Villagorgona';
  }

  update(dt, { player, enemies, friend, world, medsCollected, medsTotal, score = 0 }) {
    if (this.scoreValue) {
      this.scoreValue.textContent = `PUNTOS: ${score}`;
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.storyToast.classList.add('hidden');
      }
    }

    // Salud, energía y sigilo
    this.healthFill.style.width = `${player.health}%`;
    this.healthValue.textContent = Math.ceil(player.health);

    if (this.damageVignette) {
      const missing = Math.max(0, 1 - player.health / 100);
      const pulse = player.health < 35 ? (Math.sin(performance.now() * 0.008) * 0.1 + 0.1) : 0;
      const hitFlash = player.invulnTimer > 0.35 ? 0.25 : 0;
      const opacity = player.health >= 100 ? 0 : Math.min(0.95, missing * 0.85 + pulse + hitFlash);
      this.damageVignette.style.opacity = opacity.toFixed(3);
    }

    this.staminaFill.style.width = `${player.stamina}%`;
    this.staminaValue.textContent = Math.ceil(player.stamina);

    this.noiseFill.style.width = `${Math.round(player.noiseLevel * 100)}%`;
    this.stanceLabel.textContent = player.crouching ? 'SIGILO' : player.sprinting ? 'CORRIENDO' : 'DE PIE';
    if (this.rocksValue) {
      this.rocksValue.textContent = `${player.rocks} / ${player.maxRocks}`;
    }

    // Actualizar slots dinámicos del hotbar (limpiar si el ítem se quedó en 0)
    this.slotEls.forEach((el, idx) => {
      el.classList.toggle('active', idx === player.activeSlot);
      let itemKey = player.hotbar[idx] ?? null;
      if (itemKey && !this.hasItem(itemKey, { player, medsCollected })) {
        player.hotbar[idx] = null;
        itemKey = null;
      }
      this.applySlotVisual(el, idx, itemKey, { player, medsCollected, medsTotal });
    });

    this.hiddenBadge.classList.toggle('hidden', !player.inBush);

    // Sospecha máxima de enemigos cercanos
    let maxSuspicion = 0;
    let anyAlert = false;
    for (const e of enemies) {
      if (e.suspicion > maxSuspicion) maxSuspicion = e.suspicion;
      if (e.state === 'ALERT') anyAlert = true;
    }

    this.alertBadge.classList.toggle('hidden', !anyAlert);
    this.detectionWrap.classList.toggle('hidden', maxSuspicion < 0.08 && !anyAlert);
    this.detectionFill.style.width = `${Math.round((anyAlert ? 1 : maxSuspicion) * 100)}%`;

    // Zona y distancia
    this.zoneName.textContent = this.getZoneName(player.position);
    const distExit = Math.round(player.position.distanceTo(world.exitZone));
    this.zoneCoords.textContent = `Distancia a la carretera: ${distExit}m`;

    // Objetivos
    if (world?.isMazeLevel) {
      if (world.hasTotem) {
        this.objectiveText.textContent = '¡Tienes el Tótem de la Bruja! Vuelve al carro';
        this.subObjectiveText.textContent = `Tótem capturado • Carro a ${distExit}m`;
      } else if (medsCollected < medsTotal) {
        this.objectiveText.textContent = 'Busca Pala y Encendedor para quemar los 4 huesos malditos';
        this.subObjectiveText.textContent = `Huesos quemados: ${medsCollected}/${medsTotal} • Pala:${world.hasShovel ? '✓' : '✗'} • Encendedor:${world.hasLighter ? '✓' : '✗'}`;
      } else {
        this.objectiveText.textContent = '¡La Bruja ya es mortal! Mátala para obtener su Tótem';
        this.subObjectiveText.textContent = 'Huesos quemados (4/4) • Busca y elimina a la Bruja';
      }
      this.friendPanel.classList.add('hidden');
    } else if (friend.state === 'SEDATED') {
      if (medsCollected < medsTotal) {
        this.objectiveText.textContent = 'Sebas: infíltrate en Villagorgona y consigue los medicamentos';
        this.subObjectiveText.textContent = `Medicamentos: ${medsCollected} / ${medsTotal}`;
      } else {
        this.objectiveText.textContent = 'Ve al Ranchón del Noroeste y despierta a Juancho';
        this.subObjectiveText.textContent = `Medicamentos listos (${medsCollected}/${medsTotal}) • ¡Cuidado con su mujer!`;
      }
      this.friendPanel.classList.add('hidden');
    } else {
      this.objectiveText.textContent = '¡Escolta a Juancho hasta el carro en la carretera!';
      this.subObjectiveText.textContent = `Juancho siguiéndote • Salida a ${distExit}m`;
      this.friendPanel.classList.remove('hidden');
      this.friendHealthFill.style.width = `${friend.health}%`;
      this.friendStateText.textContent = player.carryingFriend ? 'En brazos' : 'Siguiéndote';
    }

    const cx = Math.round(player.position.x / 10) * 10;
    const cz = Math.round(player.position.z / 10) * 10;
    this.exploredCells.add(`${cx},${cz}`);

    this.lastMinimapArgs = { player, enemies, friend, world };
    if (this.phoneOpen) {
      if (this.phoneZone) this.phoneZone.textContent = this.zoneName?.textContent || '';
      this.minimapTimer -= dt;
      if (this.minimapTimer <= 0) {
        this.minimapTimer = 0.085;
        this.drawMinimap(this.lastMinimapArgs);
      }
    }
  }

  drawMinimap({ player, enemies, friend, world }) {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Fondo negro sin explorar (niebla de guerra)
    ctx.fillStyle = '#050b07';
    ctx.fillRect(0, 0, w, h);

    const toMap = (x, z) => ({
      mx: ((x + 125) / 250) * w,
      my: ((z + 150) / 455) * h,
    });
    const revealRadiusPx = (24 / 250) * w;

    // Recortar minimapa solo a lo ya recorrido
    ctx.save();
    ctx.beginPath();
    for (const key of this.exploredCells) {
      const [ex, ez] = key.split(',').map(Number);
      const ep = toMap(ex, ez);
      ctx.moveTo(ep.mx + revealRadiusPx, ep.my);
      ctx.arc(ep.mx, ep.my, revealRadiusPx, 0, Math.PI * 2);
    }
    ctx.clip();

    ctx.fillStyle = '#0c1b10';
    ctx.fillRect(0, 0, w, h);

    // Carretera
    const roadTop = toMap(-125, 284);
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, roadTop.my, w, 8);

    // Red de caminos del bosque (múltiples bifurcaciones)
    ctx.strokeStyle = '#6b4f35';
    ctx.lineWidth = 2.6;
    for (const poly of FOREST_TRAILS) {
      ctx.beginPath();
      poly.forEach(([tx, tz], idx) => {
        const p = toMap(tx, tz);
        if (idx === 0) ctx.moveTo(p.mx, p.my);
        else ctx.lineTo(p.mx, p.my);
      });
      ctx.stroke();
    }

    // Chozas
    ctx.fillStyle = '#92400e';
    for (const hut of world.huts) {
      const p = toMap(hut.x, hut.z);
      ctx.beginPath();
      ctx.arc(p.mx, p.my, hut.isBossHut ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Salida si amigo despierto
    if (friend.state === 'FOLLOWING') {
      const ex = toMap(world.exitZone.x, world.exitZone.z);
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ex.mx, ex.my, 7, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Medicamentos sin recoger
    ctx.fillStyle = '#4ade80';
    for (const m of world.medicineSpots) {
      if (m.collected) continue;
      const p = toMap(m.x, m.z);
      ctx.fillRect(p.mx - 2.5, p.my - 2.5, 5, 5);
    }

    // Enemigos
    for (const e of enemies) {
      const p = toMap(e.position.x, e.position.z);
      ctx.fillStyle = e.isBoss ? '#f43f5e' : e.state === 'ALERT' ? '#ef4444' : '#fb923c';
      ctx.beginPath();
      ctx.arc(p.mx, p.my, e.isBoss ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // Amigo raptado
    const fp = toMap(friend.position.x, friend.position.z);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(fp.mx, fp.my, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Jugador + dirección cámara (siempre visible fuera del clip)
    ctx.restore();
    const pp = toMap(player.position.x, player.position.z);
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(pp.mx, pp.my, 4, 0, Math.PI * 2);
    ctx.fill();

    const lookX = -Math.sin(player.yaw) * 10;
    const lookZ = -Math.cos(player.yaw) * 10;
    ctx.strokeStyle = '#bae6fd';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(pp.mx, pp.my);
    ctx.lineTo(pp.mx + lookX, pp.my + lookZ);
    ctx.stroke();
  }

  hasItem(key, { player, medsCollected }) {
    if (key === 'flashlight') return Boolean(player.hasFlashlight);
    if (key === 'rocks') return player.rocks > 0;
    if (key === 'meds') return medsCollected > 0;
    if (key === 'bandages') return player.bandages > 0;
    if (key === 'cloth') return player.cloth > 0;
    if (key === 'alcohol') return player.alcohol > 0;
    if (key === 'shotgun') return Boolean(player.hasShotgun);
    if (key === 'shells') return player.shotgunReserve > 0;
    if (key === 'vsk') return Boolean(player.hasVsk);
    if (key === 'vskAmmo') return player.vskReserve > 0;
    if (key === 'crucifix') return Boolean(player.hasCrucifix && (player.crucifixUses ?? 0) > 0);
    return false;
  }

  getItemMeta(key, { player, medsCollected, medsTotal }) {
    if (key === 'flashlight') {
      return {
        icon: '🔦',
        name: 'Linterna',
        badge: player.flashlightOn ? 'ON' : 'OFF',
        badgeClass: player.flashlightOn ? 'on' : 'off',
      };
    }
    if (key === 'rocks') {
      return { icon: '🪨', name: 'Piedra', badge: `x${player.rocks}` };
    }
    if (key === 'meds') {
      return { icon: '💊', name: 'Medicina', badge: `x${medsCollected}` };
    }
    if (key === 'bandages') {
      return { icon: '🩹', name: 'Venda', badge: `x${player.bandages}` };
    }
    if (key === 'cloth') {
      return { icon: '🧻', name: 'Tela', badge: `x${player.cloth}` };
    }
    if (key === 'alcohol') {
      return { icon: '🧪', name: 'Alcohol', badge: `x${player.alcohol}` };
    }
    if (key === 'shotgun') {
      return {
        icon: '🔫',
        name: 'Escopeta',
        badge: `${player.shotgunMag}/${player.shotgunMagSize}`,
      };
    }
    if (key === 'shells') {
      return { icon: '🧨', name: 'Cartuchos', badge: `x${player.shotgunReserve}` };
    }
    if (key === 'vsk') {
      return {
        icon: '🎯',
        name: 'Rifle VSK',
        badge: `${player.vskMag}/${player.vskMagSize}`,
      };
    }
    if (key === 'vskAmmo') {
      return { icon: '🔋', name: 'Balas VSK', badge: `x${player.vskReserve}` };
    }
    if (key === 'crucifix') {
      const uses = player.crucifixUses ?? 0;
      return { icon: '✝️', name: 'Crucifijo', badge: `${uses}/3`, badgeClass: uses <= 1 ? 'off' : 'on' };
    }
    return null;
  }

  applySlotVisual(el, idx, itemKey, ctx) {
    const iconEl = el.querySelector('.slot-icon');
    const nameEl = el.querySelector('.slot-name');
    const countEl = el.querySelector('.slot-count');
    const meta = itemKey ? this.getItemMeta(itemKey, ctx) : null;
    el.classList.toggle('empty', !meta);
    if (meta) {
      if (iconEl) iconEl.textContent = meta.icon;
      if (nameEl) nameEl.textContent = meta.name;
      if (countEl) {
        countEl.textContent = meta.badge;
        countEl.className = `slot-count ${meta.badgeClass ?? ''}`.trim();
      }
    } else {
      if (iconEl) iconEl.textContent = '';
      if (nameEl) nameEl.textContent = 'Vacío';
      if (countEl) {
        countEl.textContent = '';
        countEl.className = 'slot-count';
      }
    }
  }

  renderInventoryModal({ player, medsCollected, medsTotal }) {
    if (!this.backpackGrid || !this.modalHotbarGrid) return;
    const ctx = { player, medsCollected, medsTotal };

    if (!player.backpack) {
      player.backpack = new Array(10).fill(null);
    }

    // Sincronizar mochila: quitar ítems en 0 y colocar ítems nuevos en el primer slot vacío
    const candidateKeys = ['flashlight', 'rocks', 'meds', 'bandages', 'cloth', 'alcohol', 'shotgun', 'shells', 'vsk', 'vskAmmo', 'crucifix'];
    for (let i = 0; i < player.backpack.length; i++) {
      const k = player.backpack[i];
      if (k && !this.hasItem(k, ctx)) player.backpack[i] = null;
    }
    for (const k of candidateKeys) {
      if (this.hasItem(k, ctx) && !player.backpack.includes(k)) {
        const emptyIdx = player.backpack.indexOf(null);
        if (emptyIdx !== -1) player.backpack[emptyIdx] = k;
      }
    }

    const craftStatus = document.getElementById('craft-status');
    const craftBtn = document.getElementById('btn-craft-bandage');
    if (craftStatus) {
      craftStatus.textContent = `Tela: ${player.cloth}/1 · Alcohol: ${player.alcohol}/1 · Vendas: ${player.bandages}`;
    }
    if (craftBtn) {
      const canCraft = player.cloth >= 1 && player.alcohol >= 1;
      craftBtn.disabled = !canCraft;
      craftBtn.textContent = canCraft ? 'CONSTRUIR VENDA (+1)' : 'FALTAN MATERIALES';
    }

    this.backpackGrid.innerHTML = '';
    for (let i = 0; i < 10; i++) {
      const key = player.backpack[i];
      const meta = key ? this.getItemMeta(key, ctx) : null;
      const cell = document.createElement('div');
      cell.className = `bp-slot ${meta ? 'filled' : 'empty'}`;

      if (meta) {
        const draggable = key !== 'shells' && key !== 'vskAmmo' && key !== 'cloth' && key !== 'alcohol';
        cell.draggable = draggable;
        if (!draggable) cell.style.cursor = 'default';
        cell.innerHTML = `<span class="slot-icon">${meta.icon}</span><span class="slot-name">${meta.name}</span><span class="slot-count ${meta.badgeClass ?? ''}">${meta.badge}</span>`;
        if (draggable) {
          cell.addEventListener('dragstart', (e) => {
            e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'backpack', bpIdx: i, key }));
          });
        }
      }

      cell.addEventListener('dragover', (e) => {
        e.preventDefault();
        cell.classList.add('drag-over');
      });
      cell.addEventListener('dragleave', () => {
        cell.classList.remove('drag-over');
      });
      cell.addEventListener('drop', (e) => {
        e.preventDefault();
        cell.classList.remove('drag-over');
        try {
          const payload = JSON.parse(e.dataTransfer.getData('text/plain'));
          if (payload.type === 'backpack' && payload.bpIdx !== i) {
            const tmp = player.backpack[i];
            player.backpack[i] = player.backpack[payload.bpIdx];
            player.backpack[payload.bpIdx] = tmp;
            this.renderInventoryModal(ctx);
          }
        } catch {}
      });

      this.backpackGrid.appendChild(cell);
    }

    this.modalHotbarGrid.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const slotEl = document.createElement('div');
      slotEl.className = `inv-slot ${i === player.activeSlot ? 'active' : ''}`;
      slotEl.innerHTML = `<span class="slot-key">${i + 1}</span><span class="slot-icon"></span><span class="slot-name">Vacío</span><span class="slot-count"></span>`;
      let itemKey = player.hotbar[i] ?? null;
      if (itemKey && !this.hasItem(itemKey, ctx)) {
        player.hotbar[i] = null;
        itemKey = null;
      }
      this.applySlotVisual(slotEl, i, itemKey, ctx);

      if (itemKey) {
        slotEl.draggable = true;
        slotEl.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', JSON.stringify({ type: 'slot', fromIdx: i, key: itemKey }));
        });
      }

      slotEl.addEventListener('dragover', (e) => {
        e.preventDefault();
        slotEl.classList.add('drag-over');
      });
      slotEl.addEventListener('dragleave', () => {
        slotEl.classList.remove('drag-over');
      });
      slotEl.addEventListener('drop', (e) => {
        e.preventDefault();
        slotEl.classList.remove('drag-over');
        try {
          const payload = JSON.parse(e.dataTransfer.getData('text/plain'));
          if (payload.type === 'backpack' || payload.type === 'item') {
            const prevIdx = player.hotbar.indexOf(payload.key);
            if (prevIdx !== -1) player.hotbar[prevIdx] = null;
            player.hotbar[i] = payload.key;
            player.activeSlot = i;
          } else if (payload.type === 'slot' && payload.fromIdx !== i) {
            const tmp = player.hotbar[i];
            player.hotbar[i] = player.hotbar[payload.fromIdx];
            player.hotbar[payload.fromIdx] = tmp;
            player.activeSlot = i;
          }
          this.renderInventoryModal(ctx);
        } catch {}
      });
      slotEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        player.hotbar[i] = null;
        this.renderInventoryModal(ctx);
      });

      this.modalHotbarGrid.appendChild(slotEl);
    }
  }
}
