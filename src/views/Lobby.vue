<template>
  <div class="lobby">
    <header class="hero">
      <div class="brand">
        <span class="logo">🀄</span>
        <div>
          <h1>棋牌乐</h1>
          <p>网页棋牌游戏厅 · 单机 AI 陪打 · 真人联机对战</p>
        </div>
      </div>
      <div class="hero-tag">在线 · {{ onlineFake }} 人正在玩</div>
    </header>

    <main class="content">
      <h2 class="section-title">选择游戏</h2>
      <div class="grid">
        <div
          v-for="g in games"
          :key="g.id"
          class="game-card"
          :class="{ disabled: !g.ready }"
          :style="cardStyle(g)"
        >
          <div class="card-glow"></div>
          <div class="card-icon">{{ g.icon }}</div>
          <div class="card-body">
            <div class="card-head">
              <h3>{{ g.name }}</h3>
              <span class="players-tag">{{ g.players }}</span>
            </div>
            <p class="subtitle">{{ g.subtitle }}</p>
            <p class="desc">{{ g.description }}</p>
          </div>
          <div v-if="g.ready" class="card-actions">
            <button class="btn lg" @click="enter(g, 'single')">单机练习</button>
            <button class="btn ghost" @click="enter(g, 'online')">联机对战</button>
          </div>
          <div v-else class="coming">即将上线</div>
        </div>

        <!-- 预留位：展示框架可扩展 -->
        <div class="game-card placeholder">
          <div class="card-icon">➕</div>
          <div class="card-body">
            <h3>更多游戏</h3>
            <p class="desc">麻将 · 跑得快 · 掼蛋 …<br />框架已预留，敬请期待</p>
          </div>
        </div>
      </div>
    </main>

    <footer class="foot">© {{ year }} 棋牌乐 · 由 Vue 3 驱动</footer>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { getGames } from '@/core/gameRegistry.js';

const router = useRouter();
const games = getGames();
const year = new Date().getFullYear();
const onlineFake = 1280 + Math.floor(Math.random() * 600);

function cardStyle(g) {
  const [a, b] = g.accent || ['#334155', '#1e293b'];
  return { '--ca': a, '--cb': b };
}

function enter(g, mode) {
  if (!g.ready) return;
  router.push({ name: mode, params: { gameId: g.id } });
}
</script>

<style scoped>
.lobby {
  max-width: 1120px;
  margin: 0 auto;
  padding: 32px 24px 60px;
}
.hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 22px 28px;
  border-radius: var(--radius);
  background: linear-gradient(120deg, rgba(99, 102, 241, 0.18), rgba(244, 201, 93, 0.1));
  border: 1px solid var(--panel-border);
  box-shadow: var(--shadow-md);
  backdrop-filter: blur(8px);
}
.brand {
  display: flex;
  align-items: center;
  gap: 18px;
}
.logo {
  font-size: 52px;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.4));
}
.brand h1 {
  font-size: 32px;
  letter-spacing: 0.06em;
  background: linear-gradient(90deg, #fff, var(--gold));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.brand p {
  color: var(--text-dim);
  margin-top: 4px;
  font-size: 14px;
}
.hero-tag {
  padding: 8px 16px;
  border-radius: 999px;
  background: rgba(52, 211, 153, 0.12);
  border: 1px solid rgba(52, 211, 153, 0.4);
  color: var(--green);
  font-size: 13px;
  font-weight: 600;
}
.section-title {
  margin: 40px 4px 18px;
  font-size: 20px;
  color: var(--text-dim);
  font-weight: 600;
}
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 22px;
}
.game-card {
  position: relative;
  overflow: hidden;
  border-radius: 20px;
  padding: 26px;
  background: linear-gradient(155deg, color-mix(in srgb, var(--ca) 40%, #0c1426), var(--bg-2));
  border: 1px solid var(--panel-border);
  box-shadow: var(--shadow-md);
  transition: transform 0.2s ease, box-shadow 0.2s ease;
  min-height: 230px;
  display: flex;
  flex-direction: column;
}
.game-card:hover {
  transform: translateY(-4px);
  box-shadow: var(--shadow-lg);
}
.card-glow {
  position: absolute;
  inset: -40% 50% auto -10%;
  height: 200px;
  background: radial-gradient(circle, color-mix(in srgb, var(--ca) 55%, transparent), transparent 70%);
  filter: blur(20px);
  opacity: 0.7;
  pointer-events: none;
}
.card-icon {
  font-size: 46px;
  filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.4));
}
.card-body {
  margin-top: 14px;
  flex: 1;
}
.card-head {
  display: flex;
  align-items: center;
  gap: 12px;
}
.card-head h3 {
  font-size: 24px;
}
.players-tag {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  color: var(--text-dim);
}
.subtitle {
  color: var(--gold);
  margin-top: 6px;
  font-size: 14px;
  font-weight: 600;
}
.desc {
  color: var(--text-dim);
  margin-top: 8px;
  font-size: 13px;
  line-height: 1.6;
}
.card-actions {
  display: flex;
  gap: 12px;
  margin-top: 18px;
}
.coming {
  margin-top: 18px;
  color: var(--text-mute);
  font-weight: 600;
}
.placeholder {
  align-items: center;
  justify-content: center;
  text-align: center;
  border-style: dashed;
  background: rgba(255, 255, 255, 0.02);
}
.placeholder .card-body {
  flex: none;
}
.foot {
  margin-top: 48px;
  text-align: center;
  color: var(--text-mute);
  font-size: 13px;
}
@media (max-width: 640px) {
  .hero {
    flex-direction: column;
    gap: 14px;
    align-items: flex-start;
  }
}
</style>
