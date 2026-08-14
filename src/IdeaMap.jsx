import React, { useState, useRef, useLayoutEffect, useEffect, useCallback } from "react";
import { Plus, Link2, Undo2, Save, Wand2, X } from "lucide-react";

const ACCENTS = ["#7C9473", "#D2A24C", "#C4665A", "#5C7A99"];
const CONNECT_COLOR = "#3D7A7A";
const TRANSFORM_COLOR = "#7A5CB5";
const SLOT_COUNT = 3;

const CARD_WORDS = [
  "ホテル", "教育", "ゲーム", "農業", "コミュニティ", "サブスク",
  "旅", "音楽", "スポーツ", "ペット", "高齢者", "子ども",
  "夜", "朝", "森", "海", "図書館", "銭湯",
  "祭り", "アート", "ファッション", "環境", "リサイクル", "宇宙",
  "医療", "福祉", "交通", "職人", "学校", "キャンプ",
  "温泉", "駅", "商店街", "映画", "写真", "手紙",
  "ラジオ", "動物園", "占い", "ボードゲーム", "フリーマーケット",
  "民泊", "ワーケーション", "シェアハウス", "同窓会", "地域通貨",
];

// 変化カード:「○○化」を通して別世界のルールを持ち込むためのカード。
// 追加しやすいよう、name と features の配列だけで管理する。
const TRANSFORM_CARDS = [
  { name: "RPG化", features: ["レベル", "経験値", "クエスト", "アイテム", "ボス", "報酬"] },
  { name: "ホテル化", features: ["予約", "会員制度", "コンシェルジュ", "ラウンジ", "非日常", "おもてなし"] },
  { name: "ディズニー化", features: ["世界観", "キャスト", "パレード", "マスコット", "裏側を見せない", "感動体験"] },
  { name: "学校化", features: ["時間割", "宿題", "部活", "先生", "成績", "卒業"] },
  { name: "図書館化", features: ["貸出", "静けさ", "分類", "司書", "滞在", "検索"] },
  { name: "Apple化", features: ["ミニマル", "体験設計", "エコシステム", "発表会", "こだわりの梱包", "ブランド信仰"] },
  { name: "コストコ化", features: ["会員制", "大容量", "倉庫感", "試食", "限定品", "宝探し"] },
];

function seedFromId(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 1000;
  return h / 1000;
}

function loadSlotLabels() {
  const labels = [];
  for (let i = 1; i <= SLOT_COUNT; i++) {
    try {
      const raw = localStorage.getItem(`ideamap-slot-${i}`);
      if (!raw) {
        labels.push(null);
        continue;
      }
      const data = JSON.parse(raw);
      labels.push(data.themeText && data.themeText.trim() ? data.themeText : "(無題)");
    } catch {
      labels.push(null);
    }
  }
  return labels;
}

export default function IdeaMap() {
  const containerRef = useRef(null);
  const dragRef = useRef({ id: null, offsetX: 0, offsetY: 0, startClientX: 0, startClientY: 0 });
  const panelDragRef = useRef({ key: null, startClientX: 0, startClientY: 0, startLeft: 0, startTop: 0 });
  const cardPanelRef = useRef(null);
  const transformPanelRef = useRef(null);
  const savePanelRef = useRef(null);
  const panStartRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const pinchRef = useRef({ startDist: 0, startScale: 1, startMidX: 0, startMidY: 0, startTx: 0, startTy: 0 });
  const pointersRef = useRef(new Map());
  const transformRef = useRef({ x: 0, y: 0, scale: 1 });
  const historyRef = useRef([]);

  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 });
  const [themeText, setThemeText] = useState("");
  const [nodes, setNodes] = useState([]);
  const [connections, setConnections] = useState([]);
  const [initialized, setInitialized] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const [dragId, setDragId] = useState(null);
  const [isPanning, setIsPanning] = useState(false);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });
  const [connectMode, setConnectMode] = useState(false);
  const [selectedForConnect, setSelectedForConnect] = useState(null);
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [cardOpen, setCardOpen] = useState(false);
  const [cardState, setCardState] = useState({ history: [], index: -1 });
  const [transformOpen, setTransformOpen] = useState(false);
  const [transformState, setTransformState] = useState({ history: [], index: -1 });
  const [transformExpanded, setTransformExpanded] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [editingNodeId, setEditingNodeId] = useState(null);
  const [editingText, setEditingText] = useState("");
  const [canUndo, setCanUndo] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [slotLabels, setSlotLabels] = useState(loadSlotLabels);
  const [panelPositions, setPanelPositions] = useState({ card: null, transform: null, save: null });
  const [draggingPanel, setDraggingPanel] = useState(null);

  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  // コンテナサイズ計測 + 中心ノードの初期配置
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      setContainerSize({ width: rect.width, height: rect.height });
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (initialized || containerSize.width === 0) return;
    setNodes([
      {
        id: "center",
        isCenter: true,
        x: containerSize.width / 2,
        y: containerSize.height / 2,
      },
    ]);
    setInitialized(true);
  }, [containerSize, initialized]);

  // --- 操作の巻き戻し(Undo) ---
  const snapshot = () => {
    historyRef.current.push({
      nodes: nodes.map((n) => ({ ...n })),
      connections: connections.map((c) => ({ ...c })),
      themeText,
    });
    if (historyRef.current.length > 50) historyRef.current.shift();
    setCanUndo(true);
  };

  const handleUndo = () => {
    const prev = historyRef.current.pop();
    if (!prev) return;
    setNodes(prev.nodes);
    setConnections(prev.connections);
    setThemeText(prev.themeText);
    if (historyRef.current.length === 0) setCanUndo(false);
  };

  // --- ノード追加(通常の入力 / 発想カード / 変化カード 共通) ---
  const addNode = useCallback((textOverride, parentIdOverride) => {
    const text = (textOverride ?? inputValue).trim();
    if (!text) return;

    snapshot();

    const centerN = nodes.find((n) => n.isCenter);
    const parentId = parentIdOverride || selectedNodeId;
    const parent = nodes.find((n) => n.id === parentId) || centerN || { x: 0, y: 0, isCenter: true };

    const angle = Math.random() * Math.PI * 2;
    const radius = 150 + Math.random() * 60;
    const x = parent.x + Math.cos(angle) * radius;
    const y = parent.y + Math.sin(angle) * radius;

    const id = `n-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const colorIndex = nodes.filter((n) => !n.isCenter).length % ACCENTS.length;

    setNodes((prev) => [
      ...prev,
      { id, text, x, y, isCenter: false, color: ACCENTS[colorIndex] },
    ]);

    if (parent && !parent.isCenter) {
      setConnections((c) => [
        ...c,
        { id: `c-${Date.now()}-${Math.floor(Math.random() * 1000)}`, a: parent.id, b: id },
      ]);
    }

    if (!textOverride) setInputValue("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inputValue, nodes, connections, themeText, selectedNodeId]);

  // --- ノード削除 ---
  const deleteNode = (id) => {
    snapshot();
    setNodes((prev) => prev.filter((n) => n.id !== id));
    setConnections((prev) => prev.filter((c) => c.a !== id && c.b !== id));
    setSelectedNodeId((prev) => (prev === id ? null : prev));
    setEditingNodeId((prev) => (prev === id ? null : prev));
  };

  // --- 発想カード ---
  const nextCard = useCallback(() => {
    setCardState((prev) => {
      if (prev.index < prev.history.length - 1) {
        return { ...prev, index: prev.index + 1 };
      }
      const w = CARD_WORDS[Math.floor(Math.random() * CARD_WORDS.length)];
      return { history: [...prev.history, w], index: prev.history.length };
    });
  }, []);

  const prevCard = useCallback(() => {
    setCardState((prev) => ({ ...prev, index: Math.max(0, prev.index - 1) }));
  }, []);

  const toggleCard = () => {
    setCardOpen((prevOpen) => {
      const next = !prevOpen;
      if (next) {
        setTransformOpen(false);
        setPanelPositions((prev) => ({ ...prev, card: null }));
        setCardState((prev) => {
          if (prev.history.length > 0) return prev;
          const w = CARD_WORDS[Math.floor(Math.random() * CARD_WORDS.length)];
          return { history: [w], index: 0 };
        });
      }
      return next;
    });
  };

  const cardWord =
    cardState.index >= 0 ? cardState.history[cardState.index] : null;
  const canGoBack = cardState.index > 0;

  // --- 変化カード ---
  const toggleTransform = () => {
    setTransformOpen((prevOpen) => {
      const next = !prevOpen;
      if (next) {
        setCardOpen(false);
        setTransformExpanded(false);
        setPanelPositions((prev) => ({ ...prev, transform: null }));
        setTransformState((prev) => {
          if (prev.history.length > 0) return prev;
          const i = Math.floor(Math.random() * TRANSFORM_CARDS.length);
          return { history: [i], index: 0 };
        });
      }
      return next;
    });
  };

  const nextTransform = () => {
    setTransformState((prev) => {
      if (prev.index < prev.history.length - 1) {
        return { ...prev, index: prev.index + 1 };
      }
      const i = Math.floor(Math.random() * TRANSFORM_CARDS.length);
      return { history: [...prev.history, i], index: prev.history.length };
    });
    setTransformExpanded(false);
  };

  const prevTransform = () => {
    setTransformState((prev) => ({ ...prev, index: Math.max(0, prev.index - 1) }));
    setTransformExpanded(false);
  };

  const transformCard =
    transformState.index >= 0 ? TRANSFORM_CARDS[transformState.history[transformState.index]] : TRANSFORM_CARDS[0];
  const canGoBackTransform = transformState.index > 0;

  // --- ノード編集 ---
  const startEditNode = (node) => {
    if (connectMode) return;
    setEditingNodeId(node.id);
    setEditingText(node.text);
  };

  const commitEditNode = () => {
    if (!editingNodeId) return;
    const text = editingText.trim();
    if (text) {
      snapshot();
      setNodes((prev) =>
        prev.map((n) => (n.id === editingNodeId ? { ...n, text } : n))
      );
    }
    setEditingNodeId(null);
  };

  // --- ノードのドラッグ移動 / クリックで選択 / つなぐモードのクリック(マウス・タッチ共通) ---
  const handleNodePointerDown = (e, node) => {
    e.stopPropagation();
    if (editingNodeId === node.id) return;

    if (connectMode) {
      setSelectedForConnect((prev) => {
        if (!prev) return node.id;
        if (prev === node.id) return null;
        snapshot();
        setConnections((c) => {
          const exists = c.some(
            (conn) =>
              (conn.a === prev && conn.b === node.id) ||
              (conn.a === node.id && conn.b === prev)
          );
          if (exists) {
            return c.filter(
              (conn) =>
                !(
                  (conn.a === prev && conn.b === node.id) ||
                  (conn.a === node.id && conn.b === prev)
                )
            );
          }
          return [...c, { id: `c-${Date.now()}`, a: prev, b: node.id }];
        });
        return null;
      });
      return;
    }

    snapshot();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // キャプチャ非対応環境では無視して通常のドラッグにフォールバック
    }
    const rect = containerRef.current.getBoundingClientRect();
    const t = transformRef.current;
    const worldX = (e.clientX - rect.left - t.x) / t.scale;
    const worldY = (e.clientY - rect.top - t.y) / t.scale;
    dragRef.current = {
      id: node.id,
      offsetX: worldX - node.x,
      offsetY: worldY - node.y,
      startClientX: e.clientX,
      startClientY: e.clientY,
    };
    setDragId(node.id);
  };

  useLayoutEffect(() => {
    if (!dragId) return;

    const handleMove = (e) => {
      const rect = containerRef.current.getBoundingClientRect();
      const t = transformRef.current;
      const worldX = (e.clientX - rect.left - t.x) / t.scale;
      const worldY = (e.clientY - rect.top - t.y) / t.scale;
      const { id, offsetX, offsetY } = dragRef.current;
      const x = worldX - offsetX;
      const y = worldY - offsetY;
      setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, x, y } : n)));
    };
    const handleUp = (e) => {
      const { id, startClientX, startClientY } = dragRef.current;
      const dx = e.clientX - startClientX;
      const dy = e.clientY - startClientY;
      if (Math.sqrt(dx * dx + dy * dy) < 5) {
        setSelectedNodeId(id);
      }
      setDragId(null);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragId]);

  // --- 背景ドラッグでパン(1本指) / ピンチでズーム(2本指)。マウス・タッチ共通 ---
  const handleCanvasPointerDown = (e) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // キャプチャ非対応環境では無視
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      setSelectedNodeId(null);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        tx: transformRef.current.x,
        ty: transformRef.current.y,
      };
      setIsPanning(true);
    } else if (pointersRef.current.size === 2) {
      setIsPanning(false);
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchRef.current = {
        startDist: dist || 1,
        startScale: transformRef.current.scale,
        startMidX: (pts[0].x + pts[1].x) / 2,
        startMidY: (pts[0].y + pts[1].y) / 2,
        startTx: transformRef.current.x,
        startTy: transformRef.current.y,
      };
    }
  };

  useEffect(() => {
    const handleMove = (e) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (pointersRef.current.size >= 2) {
        const pts = Array.from(pointersRef.current.values()).slice(0, 2);
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        const scaleRatio = dist / pinchRef.current.startDist;
        const newScale = Math.min(2.5, Math.max(0.4, pinchRef.current.startScale * scaleRatio));
        const rect = containerRef.current.getBoundingClientRect();
        const midX = pinchRef.current.startMidX - rect.left;
        const midY = pinchRef.current.startMidY - rect.top;
        const ratio = newScale / pinchRef.current.startScale;
        setTransform({
          scale: newScale,
          x: midX - (midX - pinchRef.current.startTx) * ratio,
          y: midY - (midY - pinchRef.current.startTy) * ratio,
        });
      } else if (pointersRef.current.size === 1) {
        const { x, y, tx, ty } = panStartRef.current;
        const [p] = pointersRef.current.values();
        setTransform((t) => ({ ...t, x: tx + (p.x - x), y: ty + (p.y - y) }));
      }
    };

    const handleUp = (e) => {
      const wasTwo = pointersRef.current.size >= 2;
      pointersRef.current.delete(e.pointerId);

      if (pointersRef.current.size === 1 && wasTwo) {
        // ピンチから1本指に戻った時、飛ばないようパン基準を今の位置で取り直す
        const [p] = pointersRef.current.values();
        panStartRef.current = {
          x: p.x,
          y: p.y,
          tx: transformRef.current.x,
          ty: transformRef.current.y,
        };
        setIsPanning(true);
      } else if (pointersRef.current.size === 0) {
        setIsPanning(false);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, []);

  // --- ホイールでズーム(PC限定) ---
  const handleWheel = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const factor = e.deltaY > 0 ? 0.95 : 1.05;

    setTransform((t) => {
      const newScale = Math.min(2.5, Math.max(0.4, t.scale * factor));
      const ratio = newScale / t.scale;
      return {
        scale: newScale,
        x: mouseX - (mouseX - t.x) * ratio,
        y: mouseY - (mouseY - t.y) * ratio,
      };
    });
  };

  const handleThemeChange = (e) => {
    setThemeText(e.target.value);
    const center = nodes.find((n) => n.isCenter);
    if (!center || containerSize.width === 0) return;
    const scale = transformRef.current.scale;
    setTransform((t) => ({
      ...t,
      x: containerSize.width / 2 - center.x * scale,
      y: containerSize.height / 2 - center.y * scale,
    }));
  };

  const requestReset = () => setConfirmingReset(true);

  const confirmReset = () => {
    snapshot();
    setNodes([
      {
        id: "center",
        isCenter: true,
        x: containerSize.width / 2,
        y: containerSize.height / 2,
      },
    ]);
    setConnections([]);
    setTransform({ x: 0, y: 0, scale: 1 });
    setConnectMode(false);
    setSelectedForConnect(null);
    setSelectedNodeId(null);
    setConfirmingReset(false);
  };

  // --- 保存 / 読込 ---
  const saveToSlot = (i) => {
    const data = { themeText, nodes, connections };
    try {
      localStorage.setItem(`ideamap-slot-${i}`, JSON.stringify(data));
      setSlotLabels((prev) =>
        prev.map((label, idx) =>
          idx === i - 1 ? (themeText.trim() ? themeText : "(無題)") : label
        )
      );
    } catch {
      // 保存できなくても致命的ではないので握りつぶす
    }
  };

  const loadFromSlot = (i) => {
    try {
      const raw = localStorage.getItem(`ideamap-slot-${i}`);
      if (!raw) return;
      const data = JSON.parse(raw);
      snapshot();
      setThemeText(data.themeText || "");
      setNodes(data.nodes || []);
      setConnections(data.connections || []);
      setTransform({ x: 0, y: 0, scale: 1 });
      setSelectedNodeId(null);
    } catch {
      // 壊れたデータは無視
    }
  };

  const clearSlot = (i) => {
    try {
      localStorage.removeItem(`ideamap-slot-${i}`);
    } catch {
      // 消去できなくても致命的ではないので無視
    }
    setSlotLabels((prev) => prev.map((label, idx) => (idx === i - 1 ? null : label)));
  };

  const panelRefs = { card: cardPanelRef, transform: transformPanelRef, save: savePanelRef };

  const startPanelDrag = (e, key) => {
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // キャプチャ非対応環境では無視
    }
    const el = panelRefs[key].current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    panelDragRef.current = {
      key,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startLeft: rect.left,
      startTop: rect.top,
    };
    setDraggingPanel(key);
  };

  useLayoutEffect(() => {
    if (!draggingPanel) return;

    const handleMove = (e) => {
      const { key, startClientX, startClientY, startLeft, startTop } = panelDragRef.current;
      const left = startLeft + (e.clientX - startClientX);
      const top = startTop + (e.clientY - startClientY);
      setPanelPositions((prev) => ({ ...prev, [key]: { left, top } }));
    };
    const handleUp = () => setDraggingPanel(null);

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [draggingPanel]);

  const panelStyle = (key, width) =>
    panelPositions[key]
      ? { position: "fixed", left: panelPositions[key].left, top: panelPositions[key].top, width, maxWidth: "calc(100vw - 32px)" }
      : { position: "fixed", right: 16, bottom: 90, width, maxWidth: "calc(100vw - 32px)" };

  const centerNode = nodes.find((n) => n.isCenter);
  const ideaNodes = nodes.filter((n) => !n.isCenter);
  const findNode = (id) => nodes.find((n) => n.id === id);
  const manuallyConnectedIds = new Set(connections.flatMap((c) => [c.a, c.b]));

  const parentNode = nodes.find((n) => n.id === selectedNodeId) || centerNode;
  const parentLabel = parentNode
    ? parentNode.isCenter
      ? themeText || "テーマ"
      : parentNode.text
    : "テーマ";

  const renderCurve = (n1, n2, key, opacity = 0.55, color = "#2E3A46") => {
    const seed = seedFromId(key);
    const mx = (n1.x + n2.x) / 2;
    const my = (n1.y + n2.y) / 2;
    const dx = n2.x - n1.x;
    const dy = n2.y - n1.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const bend = 18 + seed * 14;
    const cx = mx + (-dy / len) * bend;
    const cy = my + (dx / len) * bend;
    return (
      <path
        key={key}
        d={`M ${n1.x} ${n1.y} Q ${cx} ${cy} ${n2.x} ${n2.y}`}
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
        opacity={opacity}
      />
    );
  };

  return (
    <div
      style={{
        width: "100%",
        height: "100vh",
        background: "#FBF8F2",
        position: "relative",
        overflow: "hidden",
        fontFamily: "'Noto Sans JP', sans-serif",
      }}
    >
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Klee+One:wght@400;600&family=Noto+Sans+JP:wght@400;500;700&display=swap');
        .im-header-row {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 8px;
        }
        button {
          transition: transform 0.08s ease;
        }
        button:active {
          transform: scale(0.93);
        }
        .im-tap {
          transition: transform 0.08s ease;
        }
        .im-tap:active {
          transform: scale(0.88);
        }
        @media (max-width: 640px) {
          .im-toolbar-btn { padding: 6px 10px !important; font-size: 12px !important; }
          .im-theme-box input { width: 120px !important; }
          .im-header-row { flex-direction: column; align-items: stretch; }
          .im-btn-group { justify-content: flex-start !important; }
        }
      `}</style>

      {/* 上部ツールバー(狭い画面では縦に積み重なる) */}
      <div
        className="im-header-row"
        style={{ position: "absolute", top: 12, left: 12, right: 12, zIndex: 20 }}
      >
        <div
          className="im-theme-box"
          style={{
            background: "#FFFDF8",
            border: "1.5px solid #2E3A46",
            borderRadius: 14,
            padding: "10px 16px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            boxShadow: "2px 2px 0 #2E3A4622",
            width: "fit-content",
          }}
        >
          <span style={{ fontSize: 13, color: "#5C6773", fontWeight: 500, whiteSpace: "nowrap" }}>
            テーマ
          </span>
          <input
            value={themeText}
            onChange={handleThemeChange}
            placeholder="テーマを入力する"
            style={{
              border: "none",
              outline: "none",
              fontFamily: "'Klee One', sans-serif",
              fontSize: 15,
              color: "#2E3A46",
              background: "transparent",
              width: 220,
            }}
          />
        </div>

        <div
          className="im-btn-group"
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "flex-end",
            gap: 8,
            alignItems: "center",
          }}
        >
          <button
            className="im-toolbar-btn"
            onClick={toggleCard}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: cardOpen ? "#D2A24C" : "#FFFDF8",
              color: cardOpen ? "#FFFDF8" : "#2E3A46",
              border: "1.5px solid #2E3A46",
              borderRadius: 999,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            💡 発想カード
          </button>
          <button
            className="im-toolbar-btn"
            onClick={toggleTransform}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: transformOpen ? TRANSFORM_COLOR : "#FFFDF8",
              color: transformOpen ? "#FFFDF8" : TRANSFORM_COLOR,
              border: `1.5px solid ${TRANSFORM_COLOR}`,
              borderRadius: 999,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            <Wand2 size={14} />
            変化カード
          </button>
          <button
            className="im-toolbar-btn"
            onClick={() => {
              setConnectMode((v) => !v);
              setSelectedForConnect(null);
            }}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: connectMode ? CONNECT_COLOR : "#FFFDF8",
              color: connectMode ? "#FFFDF8" : "#2E3A46",
              border: "1.5px solid #2E3A46",
              borderRadius: 999,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            <Link2 size={14} />
            つなぐモード
          </button>
          <button
            className="im-toolbar-btn"
            onClick={handleUndo}
            disabled={!canUndo}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              background: "#FFFDF8",
              color: canUndo ? "#2E3A46" : "#C7CDD3",
              border: "1.5px solid #E4DFD3",
              borderRadius: 999,
              padding: "8px 14px",
              fontSize: 13,
              fontWeight: 500,
              cursor: canUndo ? "pointer" : "not-allowed",
            }}
          >
            <Undo2 size={14} />
            戻る
          </button>
          <div style={{ position: "relative" }}>
            <button
              className="im-toolbar-btn"
              onClick={() =>
                setSaveOpen((v) => {
                  const next = !v;
                  if (next) setPanelPositions((prev) => ({ ...prev, save: null }));
                  return next;
                })
              }
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: saveOpen ? "#5C7A99" : "#FFFDF8",
                color: saveOpen ? "#FFFDF8" : "#2E3A46",
                border: "1.5px solid #2E3A46",
                borderRadius: 999,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              <Save size={14} />
              保存
            </button>
            {saveOpen && (
              <div
                ref={savePanelRef}
                style={{
                  ...panelStyle("save", 220),
                  zIndex: 30,
                  background: "#FFFDF8",
                  border: "1.5px solid #2E3A46",
                  borderRadius: 12,
                  padding: "12px 14px",
                  boxShadow: "2px 2px 0 #2E3A4622",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div
                  onPointerDown={(e) => startPanelDrag(e, "save")}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: 12,
                    color: "#5C6773",
                    fontWeight: 500,
                    cursor: "grab",
                    touchAction: "none",
                  }}
                >
                  保存
                  <span
                    className="im-tap"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setSaveOpen(false)}
                    style={{ cursor: "pointer", color: "#9AA3AD" }}
                  >
                    ✕
                  </span>
                </div>
                {[1, 2, 3].map((i) => (
                  <div
                    key={i}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                      fontSize: 12,
                      color: "#2E3A46",
                      paddingBottom: 6,
                      borderBottom: i < 3 ? "1px solid #F0EBDF" : "none",
                    }}
                  >
                    <span
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {i}: {slotLabels[i - 1] || "(空き)"}
                    </span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        onClick={() => saveToSlot(i)}
                        style={{
                          flex: 1,
                          background: "#2E3A46",
                          color: "#FBF8F2",
                          border: "none",
                          borderRadius: 999,
                          padding: "4px 6px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                      >
                        保存
                      </button>
                      <button
                        onClick={() => loadFromSlot(i)}
                        disabled={!slotLabels[i - 1]}
                        style={{
                          flex: 1,
                          background: "#FFFDF8",
                          color: slotLabels[i - 1] ? "#2E3A46" : "#C7CDD3",
                          border: "1.5px solid #E4DFD3",
                          borderRadius: 999,
                          padding: "4px 6px",
                          fontSize: 11,
                          cursor: slotLabels[i - 1] ? "pointer" : "not-allowed",
                        }}
                      >
                        読込
                      </button>
                      <button
                        onClick={() => clearSlot(i)}
                        disabled={!slotLabels[i - 1]}
                        style={{
                          flex: 1,
                          background: "#FFFDF8",
                          color: slotLabels[i - 1] ? "#C4665A" : "#E3C6C1",
                          border: "1.5px solid #F0DAD6",
                          borderRadius: 999,
                          padding: "4px 6px",
                          fontSize: 11,
                          cursor: slotLabels[i - 1] ? "pointer" : "not-allowed",
                        }}
                      >
                        消去
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div style={{ position: "relative" }}>
            <button
              className="im-toolbar-btn"
              onClick={requestReset}
              style={{
                background: "#FFFDF8",
                color: "#5C6773",
                border: "1.5px solid #E4DFD3",
                borderRadius: 999,
                padding: "8px 14px",
                fontSize: 13,
                fontWeight: 500,
                cursor: "pointer",
              }}
            >
              リセット
            </button>
            {confirmingReset && (
              <div
                style={{
                  position: "absolute",
                  top: 46,
                  right: 0,
                  background: "#FFFDF8",
                  border: "1.5px solid #2E3A46",
                  borderRadius: 12,
                  padding: "12px 14px",
                  width: 200,
                  maxWidth: "calc(100vw - 40px)",
                  boxShadow: "2px 2px 0 #2E3A4622",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  fontSize: 12,
                  color: "#2E3A46",
                }}
              >
                全部消して最初の状態に戻します。よろしいですか？
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setConfirmingReset(false)}
                    style={{
                      flex: 1,
                      background: "#FFFDF8",
                      border: "1.5px solid #E4DFD3",
                      borderRadius: 999,
                      padding: "6px 8px",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    キャンセル
                  </button>
                  <button
                    onClick={confirmReset}
                    style={{
                      flex: 1,
                      background: "#C4665A",
                      color: "#FFFDF8",
                      border: "none",
                      borderRadius: 999,
                      padding: "6px 8px",
                      fontSize: 12,
                      cursor: "pointer",
                    }}
                  >
                    消去する
                  </button>
                </div>
              </div>
            )}
          </div>
          <div
            style={{
              background: "#2E3A46",
              color: "#FBF8F2",
              borderRadius: 999,
              padding: "8px 16px",
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            アイデア {ideaNodes.length}
          </div>
        </div>
      </div>

      {/* キャンバス本体(背景ドラッグでパン、ホイール/ピンチでズーム) */}
      <div
        ref={containerRef}
        onPointerDown={handleCanvasPointerDown}
        onWheel={handleWheel}
        style={{
          width: "100%",
          height: "100%",
          cursor: isPanning ? "grabbing" : "grab",
          touchAction: "none",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
            transformOrigin: "0 0",
          }}
        >
          <div
            style={{
              position: "absolute",
              left: -1500,
              top: -1200,
              width: 4000,
              height: 3000,
              backgroundImage:
                "linear-gradient(#E4DFD3 1px, transparent 1px), linear-gradient(90deg, #E4DFD3 1px, transparent 1px)",
              backgroundSize: "28px 28px",
              zIndex: 0,
              pointerEvents: "none",
            }}
          />

          <svg
            width="4000"
            height="3000"
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              zIndex: 1,
              overflow: "visible",
              pointerEvents: "none",
            }}
          >
            {centerNode &&
              ideaNodes
                .filter((node) => !manuallyConnectedIds.has(node.id))
                .map((node) => renderCurve(centerNode, node, `c-${node.id}`, 0.35))}
            {connections.map((conn) => {
              const n1 = findNode(conn.a);
              const n2 = findNode(conn.b);
              if (!n1 || !n2) return null;
              return renderCurve(n1, n2, conn.id, 0.7, CONNECT_COLOR);
            })}
          </svg>

          {centerNode && (
            <div
              onPointerDown={(e) => handleNodePointerDown(e, centerNode)}
              style={{
                position: "absolute",
                left: centerNode.x,
                top: centerNode.y,
                transform: "translate(-50%, -50%)",
                zIndex: 10,
                minWidth: 140,
                maxWidth: 220,
                padding: "18px 22px",
                background: "#2E3A46",
                color: "#FBF8F2",
                border:
                  selectedForConnect === centerNode.id
                    ? `3px solid ${CONNECT_COLOR}`
                    : "2px solid #1B242E",
                outline: selectedNodeId === centerNode.id ? "3px dashed #2E3A46" : "none",
                outlineOffset: 3,
                borderRadius: "255px 15px 225px 15px / 15px 225px 15px 255px",
                fontFamily: "'Klee One', sans-serif",
                fontSize: 16,
                fontWeight: 600,
                textAlign: "center",
                cursor: connectMode ? "pointer" : dragId === centerNode.id ? "grabbing" : "grab",
                boxShadow: "3px 3px 0 #2E3A4633",
                userSelect: "none",
                touchAction: "none",
              }}
            >
              {themeText || "テーマを入力する"}
            </div>
          )}

          {ideaNodes.map((node) => (
            <div
              key={node.id}
              onPointerDown={(e) => handleNodePointerDown(e, node)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                startEditNode(node);
              }}
              style={{
                position: "absolute",
                left: node.x,
                top: node.y,
                transform: "translate(-50%, -50%)",
                zIndex: 10,
                minWidth: 90,
                maxWidth: 160,
                padding: "10px 16px",
                background: "#FFFDF8",
                color: "#2E3A46",
                border:
                  selectedForConnect === node.id
                    ? `3px solid ${CONNECT_COLOR}`
                    : `2px solid ${node.color}`,
                outline: selectedNodeId === node.id ? "3px dashed #2E3A46" : "none",
                outlineOffset: 3,
                borderRadius: "225px 15px 255px 15px / 15px 255px 15px 225px",
                fontFamily: "'Klee One', sans-serif",
                fontSize: 14,
                textAlign: "center",
                cursor: connectMode ? "pointer" : dragId === node.id ? "grabbing" : "grab",
                boxShadow: `2px 2px 0 ${node.color}55`,
                userSelect: "none",
                touchAction: "none",
              }}
            >
              {selectedNodeId === node.id && !connectMode && (
                <span
                  className="im-tap"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNode(node.id);
                  }}
                  style={{
                    position: "absolute",
                    top: -9,
                    right: -9,
                    width: 20,
                    height: 20,
                    borderRadius: "50%",
                    background: "#C4665A",
                    color: "#FFFDF8",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    boxShadow: "1px 1px 0 #2E3A4633",
                  }}
                >
                  <X size={12} />
                </span>
              )}
              {editingNodeId === node.id ? (
                <input
                  autoFocus
                  value={editingText}
                  onChange={(e) => setEditingText(e.target.value)}
                  onBlur={commitEditNode}
                  onKeyDown={(e) => e.key === "Enter" && commitEditNode()}
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{
                    width: "100%",
                    border: "none",
                    outline: "none",
                    background: "transparent",
                    fontFamily: "'Klee One', sans-serif",
                    fontSize: 14,
                    color: "#2E3A46",
                    textAlign: "center",
                  }}
                />
              ) : (
                node.text
              )}
            </div>
          ))}
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          bottom: 90,
          left: 16,
          zIndex: 20,
          fontSize: 11,
          color: "#9AA3AD",
          maxWidth: 200,
        }}
      >
        ホイール/ピンチでズーム・背景ドラッグで移動・ノードをタップで選択
      </div>

      {connectMode && (
        <div
          style={{
            position: "absolute",
            bottom: 130,
            left: 16,
            zIndex: 20,
            fontSize: 12,
            color: "#5C6773",
            background: "#FFFDF8",
            border: "1px solid #E4DFD3",
            borderRadius: 8,
            padding: "6px 10px",
          }}
        >
          {selectedForConnect
            ? "つなぐ先のノードをクリック"
            : "1つ目のノードをクリック"}
        </div>
      )}

      {/* 発想カード パネル */}
      {cardOpen && (
        <div
          ref={cardPanelRef}
          style={{
            ...panelStyle("card", 168),
            zIndex: 30,
            background: "#FFFDF8",
            border: "1.5px solid #2E3A46",
            borderRadius: 16,
            padding: "10px 12px",
            boxShadow: "2px 2px 0 #2E3A4622",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div
            onPointerDown={(e) => startPanelDrag(e, "card")}
            style={{
              fontSize: 11,
              color: "#5C6773",
              fontWeight: 500,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              cursor: "grab",
              touchAction: "none",
            }}
          >
            発想カード
            <span
              className="im-tap"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setCardOpen(false)}
              style={{ cursor: "pointer", color: "#9AA3AD" }}
            >
              ✕
            </span>
          </div>
          <div style={{ fontSize: 10, color: "#B0A692" }}>追加先: {parentLabel}</div>
          <div
            style={{
              fontFamily: "'Klee One', sans-serif",
              fontSize: 18,
              fontWeight: 600,
              color: "#2E3A46",
              textAlign: "center",
              padding: "6px 0",
            }}
          >
            {cardWord}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={prevCard}
              disabled={!canGoBack}
              style={{
                flex: 1,
                background: "#FFFDF8",
                color: canGoBack ? "#2E3A46" : "#C7CDD3",
                border: "1.5px solid #E4DFD3",
                borderRadius: 999,
                padding: "5px 6px",
                fontSize: 11,
                cursor: canGoBack ? "pointer" : "not-allowed",
              }}
            >
              戻る
            </button>
            <button
              onClick={nextCard}
              style={{
                flex: 1,
                background: "#FFFDF8",
                color: "#2E3A46",
                border: "1.5px solid #E4DFD3",
                borderRadius: 999,
                padding: "5px 6px",
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              次へ
            </button>
            <button
              onClick={() => addNode(cardWord)}
              style={{
                flex: 1,
                background: "#2E3A46",
                color: "#FBF8F2",
                border: "none",
                borderRadius: 999,
                padding: "5px 6px",
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              追加
            </button>
          </div>
        </div>
      )}

      {/* 変化カード パネル(見た目を発想カードと変えて区別) */}
      {transformOpen && (
        <div
          ref={transformPanelRef}
          style={{
            ...panelStyle("transform", 178),
            zIndex: 30,
            background: "#F8F5FC",
            border: `2px dashed ${TRANSFORM_COLOR}`,
            borderRadius: 8,
            padding: "10px 12px",
            boxShadow: `3px 3px 0 ${TRANSFORM_COLOR}33`,
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div
            onPointerDown={(e) => startPanelDrag(e, "transform")}
            style={{
              fontSize: 11,
              color: TRANSFORM_COLOR,
              fontWeight: 600,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              cursor: "grab",
              touchAction: "none",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <Wand2 size={12} /> 変化カード
            </span>
            <span
              className="im-tap"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => setTransformOpen(false)}
              style={{ cursor: "pointer", color: "#B3A3D6" }}
            >
              ✕
            </span>
          </div>
          <div style={{ fontSize: 10, color: "#9A87BF" }}>追加先: {parentLabel}</div>

          {!transformExpanded ? (
            <div
              className="im-tap"
              onClick={() => setTransformExpanded(true)}
              style={{
                cursor: "pointer",
                textAlign: "center",
                padding: "10px 0",
                fontFamily: "'Klee One', sans-serif",
                fontSize: 16,
                fontWeight: 600,
                color: "#5B3E8C",
                border: "1px solid #E0D3F5",
                borderRadius: 8,
                background: "#FFFFFF",
              }}
            >
              {transformCard.name}
              <div style={{ fontSize: 10, color: "#B3A3D6", marginTop: 2, fontWeight: 400 }}>
                タップして展開
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div
                className="im-tap"
                onClick={() => setTransformExpanded(false)}
                style={{
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: 600,
                  color: "#5B3E8C",
                  textAlign: "center",
                }}
              >
                {transformCard.name} ▲
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "center" }}>
                {transformCard.features.map((f) => (
                  <button
                    key={f}
                    onClick={() => addNode(f, parentNode ? parentNode.id : null)}
                    style={{
                      background: "#F1E9FB",
                      color: "#5B3E8C",
                      border: "1px solid #D7C3F0",
                      borderRadius: 999,
                      padding: "4px 8px",
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 6 }}>
            <button
              onClick={prevTransform}
              disabled={!canGoBackTransform}
              style={{
                flex: 1,
                background: "#FFFFFF",
                color: canGoBackTransform ? "#5B3E8C" : "#C7BEDF",
                border: "1px solid #E0D3F5",
                borderRadius: 999,
                padding: "5px 6px",
                fontSize: 11,
                cursor: canGoBackTransform ? "pointer" : "not-allowed",
              }}
            >
              戻る
            </button>
            <button
              onClick={nextTransform}
              style={{
                flex: 1,
                background: "#FFFFFF",
                color: "#5B3E8C",
                border: "1px solid #E0D3F5",
                borderRadius: 999,
                padding: "5px 6px",
                fontSize: 11,
                cursor: "pointer",
              }}
            >
              次へ
            </button>
          </div>
        </div>
      )}

      {/* 下部:ノード追加バー */}
      <div
        style={{
          position: "absolute",
          bottom: 20,
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: 20,
          background: "#FFFDF8",
          border: "1.5px solid #2E3A46",
          borderRadius: 999,
          padding: "8px 8px 8px 18px",
          display: "flex",
          alignItems: "center",
          gap: 8,
          boxShadow: "2px 2px 0 #2E3A4622",
          maxWidth: "calc(100% - 32px)",
        }}
      >
        <input
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addNode()}
          placeholder="新しいアイデアを入力…"
          style={{
            border: "none",
            outline: "none",
            fontFamily: "'Noto Sans JP', sans-serif",
            fontSize: 14,
            color: "#2E3A46",
            width: 200,
            minWidth: 100,
          }}
        />
        <button
          onClick={() => addNode()}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            background: "#2E3A46",
            color: "#FBF8F2",
            border: "none",
            borderRadius: 999,
            padding: "8px 14px",
            fontSize: 13,
            fontWeight: 500,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          <Plus size={15} />
          追加
        </button>
      </div>
    </div>
  );
}
