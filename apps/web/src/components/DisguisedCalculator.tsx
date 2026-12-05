"use client";

import React, { useMemo, useState } from "react";
import { Button, Card, Input, Space, Typography } from "antd";
import {
  BookOutlined,
  CompassOutlined,
  HeartOutlined,
  SearchOutlined,
  SettingOutlined,
  UnorderedListOutlined,
} from "@ant-design/icons";
import type { DecoyScreenMode } from "@/src/lib/storage";

interface DisguisedCalculatorProps {
  secretPin: string;
  onUnlock: () => void;
  title?: string;
  mode?: DecoyScreenMode;
}

interface RecipeItem {
  id: string;
  title: string;
  category: "Ethiopian" | "Quick Meals" | "Baking";
  prepMinutes: number;
  baseServings: number;
  summary: string;
  ingredients: { amount: number; unit: string; name: string }[];
  steps: string[];
}

const RECIPES: RecipeItem[] = [
  {
    id: "misir-wot",
    title: "Spiced Red Lentil Stew (Misir Wot)",
    category: "Ethiopian",
    prepMinutes: 35,
    baseServings: 4,
    summary: "Comforting red lentils simmered slowly with caramelized onions, garlic, ginger, and warm berbere.",
    ingredients: [
      { amount: 250, unit: "g", name: "split red lentils, rinsed" },
      { amount: 2, unit: "large", name: "red onions, finely diced" },
      { amount: 3, unit: "tbsp", name: "cooking oil or spiced butter" },
      { amount: 2, unit: "tbsp", name: "berbere spice blend" },
      { amount: 3, unit: "cloves", name: "garlic, minced" },
      { amount: 750, unit: "ml", name: "warm water or broth" },
    ],
    steps: [
      "Cook diced red onions in a pot over medium-low heat for 8 minutes until soft.",
      "Stir in oil, minced garlic, and berbere paste for 3 minutes until fragrant.",
      "Add rinsed lentils and warm water; cover and simmer gently for 20 minutes until tender.",
    ],
  },
  {
    id: "garlic-pasta",
    title: "Lemon Garlic Herb Pasta",
    category: "Quick Meals",
    prepMinutes: 20,
    baseServings: 2,
    summary: "Fast weekday skillet pasta tossed with olive oil, sautéed garlic, fresh parsley, and lemon zest.",
    ingredients: [
      { amount: 200, unit: "g", name: "spaghetti or penne pasta" },
      { amount: 3, unit: "tbsp", name: "olive oil" },
      { amount: 4, unit: "cloves", name: "garlic, thinly sliced" },
      { amount: 1, unit: "whole", name: "lemon (zest and juice)" },
      { amount: 20, unit: "g", name: "fresh parsley, chopped" },
    ],
    steps: [
      "Boil pasta in salted water until al dente, saving a splash of pasta water.",
      "Warm olive oil and sauté sliced garlic gently until lightly golden.",
      "Toss drained pasta with lemon, chopped parsley, black pepper, and reserved water.",
    ],
  },
  {
    id: "oat-pancakes",
    title: "Warm Spiced Oat Pancakes",
    category: "Baking",
    prepMinutes: 15,
    baseServings: 2,
    summary: "Soft skillet pancakes made with rolled oats, mashed banana, cinnamon, and milk.",
    ingredients: [
      { amount: 120, unit: "g", name: "rolled oats, blended fine" },
      { amount: 1, unit: "ripe", name: "banana, mashed" },
      { amount: 180, unit: "ml", name: "milk or oat milk" },
      { amount: 1, unit: "tsp", name: "baking powder" },
      { amount: 0.5, unit: "tsp", name: "ground cinnamon" },
    ],
    steps: [
      "Whisk oat flour, baking powder, and cinnamon in a mixing bowl.",
      "Fold in mashed banana and milk until smooth and rest 3 minutes.",
      "Cook ladles on a lightly oiled skillet for 2 minutes per side until golden.",
    ],
  },
];

const KEYS = [
  "7", "8", "9", "/",
  "4", "5", "6", "*",
  "1", "2", "3", "-",
  "C", "0", "=", "+",
];
const OPERATORS = new Set(["/", "*", "-", "+"]);

function safeEval(expr: string): string {
  const cleaned = expr.replace(/[^0-9+\-*/.]/g, "");
  if (!cleaned) return "0";
  try {
    // Simple arithmetic parser using Function on strictly sanitized arithmetic tokens
    const result = Function(`"use strict"; return (${cleaned})`)();
    if (typeof result === "number" && Number.isFinite(result)) {
      return String(Math.round(result * 100000) / 100000);
    }
    return "0";
  } catch {
    return "Error";
  }
}

function formatScaledAmount(amount: number, baseServings: number, servings: number): string {
  const scaled = (amount * servings) / baseServings;
  const rounded = Math.round(scaled * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

const OVERLAY_STYLE: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 9999,
  minHeight: "100dvh",
  background: "var(--bg-canvas, #FAF7F2)",
  padding: 20,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  overflowY: "auto",
};

const CARD_STYLE: React.CSSProperties = {
  maxWidth: 420,
  width: "100%",
  borderRadius: 20,
  background: "var(--bg-surface, #FFFDF9)",
  borderColor: "var(--border, #E6DDD0)",
};

/**
 * Full-screen decoy interface.
 * "recipe" uses the exact same top-bar + 880px main content + bottom-nav UI shell and CSS theme
 * tokens as the main application so only the visible content changes; "calculator" and "notes"
 * remain selectable alternatives.
 */
export function DisguisedCalculator({
  secretPin,
  onUnlock,
  mode = "recipe",
}: DisguisedCalculatorProps) {
  const [display, setDisplay] = useState("0");
  const [noteText, setNoteText] = useState(
    "Weekly Groceries & Tasks:\n- Teff flour (2 kg)\n- Coffee beans\n- Berbere & lentils\n- Onions & tomatoes\n- Utility bill due Friday"
  );
  const [searchEntry, setSearchEntry] = useState("");
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(RECIPES[0].id);
  const [servings, setServings] = useState<number>(RECIPES[0].baseServings);
  const [recipeTab, setRecipeTab] = useState<"home" | "saved" | "pantry">("home");
  const [savedIds, setSavedIds] = useState<string[]>(["misir-wot"]);

  const visibleRecipes = useMemo(() => {
    const q = searchEntry.trim().toLowerCase();
    const base = recipeTab === "saved" ? RECIPES.filter((r) => savedIds.includes(r.id)) : RECIPES;
    if (!q || q === secretPin.toLowerCase()) return base.length ? base : RECIPES;
    return base.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [searchEntry, secretPin, recipeTab, savedIds]);

  const activeRecipe = useMemo(
    () => visibleRecipes.find((r) => r.id === selectedRecipeId) || visibleRecipes[0] || RECIPES[0],
    [visibleRecipes, selectedRecipeId]
  );

  if (mode === "recipe") {
    const isSaved = savedIds.includes(activeRecipe.id);
    return (
      <div
        role="region"
        aria-label="Everyday Recipes"
        className="ehit-shell"
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 9999,
          minHeight: "100dvh",
          paddingBottom: 84,
          overflowY: "auto",
        }}
      >
        {/* Matches AppShell's sticky header bar exactly, swapping only content to Kitchen Notebook */}
        <header className="ehit-header">
          <div className="ehit-header-inner">
            <div className="ehit-brand-group">
              <span className="ehit-brand">
                <BookOutlined style={{ color: "var(--plum)", fontSize: 18 }} />
                <span>Kitchen Notebook</span>
              </span>
              <span className="ehit-handle-pill">Home Cooking</span>
            </div>

            <nav className="ehit-nav-desktop" aria-label="Recipe sections">
              <button
                type="button"
                className={`ehit-nav-link${recipeTab === "home" ? " ehit-nav-link--active" : ""}`}
                style={{ border: "none", background: recipeTab === "home" ? "var(--plum-soft)" : "transparent", cursor: "pointer" }}
                onClick={() => setRecipeTab("home")}
              >
                Recipes
              </button>
              <button
                type="button"
                className={`ehit-nav-link${recipeTab === "saved" ? " ehit-nav-link--active" : ""}`}
                style={{ border: "none", background: recipeTab === "saved" ? "var(--plum-soft)" : "transparent", cursor: "pointer" }}
                onClick={() => setRecipeTab("saved")}
              >
                Saved ({savedIds.length})
              </button>
              <button
                type="button"
                className={`ehit-nav-link${recipeTab === "pantry" ? " ehit-nav-link--active" : ""}`}
                style={{ border: "none", background: recipeTab === "pantry" ? "var(--plum-soft)" : "transparent", cursor: "pointer" }}
                onClick={() => setRecipeTab("pantry")}
              >
                Pantry
              </button>
            </nav>

            <div className="ehit-header-actions">
              <Button
                type="primary"
                icon={<HeartOutlined />}
                onClick={() => setRecipeTab(recipeTab === "saved" ? "home" : "saved")}
              >
                Saved ({savedIds.length})
              </Button>
            </div>
          </div>
        </header>

        {/* Matches AppShell's main container and page card styles */}
        <main style={{ maxWidth: 880, margin: "0 auto", padding: "16px 14px", width: "100%" }}>
          <div className="ehit-stack" style={{ display: "grid", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Typography.Title level={3} style={{ margin: 0 }}>
                <BookOutlined /> Everyday Recipes
              </Typography.Title>
              <Button
                size="small"
                onClick={() => {
                  setSavedIds((prev) =>
                    prev.includes(activeRecipe.id)
                      ? prev.filter((id) => id !== activeRecipe.id)
                      : [...prev, activeRecipe.id]
                  );
                }}
              >
                {isSaved ? "Remove from Saved" : "Save Recipe"}
              </Button>
            </div>

            <div className="ehit-callout ehit-callout--sage">
              <Typography.Text style={{ fontSize: 13.5 }}>
                <strong>Home Pantry &amp; Meal Ideas:</strong> Scale ingredients per serving, browse quick weekday meals, or save favorites for your weekly cooking plan.
              </Typography.Text>
            </div>

            <div className="ehit-surface" style={{ display: "grid", gap: 12 }}>
              <Space wrap>
                {RECIPES.map((recipe) => (
                  <Button
                    key={recipe.id}
                    type={activeRecipe.id === recipe.id ? "primary" : "default"}
                    onClick={() => {
                      setSelectedRecipeId(recipe.id);
                      setServings(recipe.baseServings);
                      setRecipeTab("home");
                    }}
                  >
                    {recipe.title}
                  </Button>
                ))}
              </Space>

              {recipeTab === "pantry" ? (
                <div
                  style={{
                    background: "var(--bg-subtle, #F2ECE2)",
                    borderRadius: 12,
                    padding: "14px 16px",
                  }}
                >
                  <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                    Weekly Pantry Checklist
                  </Typography.Text>
                  <ul style={{ paddingLeft: 18, margin: 0, lineHeight: 1.7 }}>
                    <li>Red lentils, chickpeas, and teff flour</li>
                    <li>Red onions, garlic, ginger, and fresh parsley</li>
                    <li>Berbere, cinnamon, olive oil, and lemons</li>
                    <li>Rolled oats, ripe bananas, and spaghetti</li>
                  </ul>
                </div>
              ) : (
                <>
                  <div
                    style={{
                      background: "var(--bg-subtle, #F2ECE2)",
                      borderRadius: 12,
                      padding: "14px 16px",
                    }}
                  >
                    <Space wrap style={{ width: "100%", justifyContent: "space-between" }}>
                      <div>
                        <span className="ehit-handle-pill" style={{ marginBottom: 6 }}>
                          {activeRecipe.category}
                        </span>
                        <Typography.Title level={4} style={{ margin: "4px 0 2px" }}>
                          {activeRecipe.title}
                        </Typography.Title>
                        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                          Prep &amp; cook time: {activeRecipe.prepMinutes} minutes
                        </Typography.Text>
                      </div>
                      <Space size={6}>
                        <Typography.Text type="secondary">Servings:</Typography.Text>
                        <Button size="small" onClick={() => setServings((s) => Math.max(1, s - 1))}>-</Button>
                        <Typography.Text strong>{servings}</Typography.Text>
                        <Button size="small" onClick={() => setServings((s) => Math.min(12, s + 1))}>+</Button>
                      </Space>
                    </Space>
                  </div>

                  <Typography.Text>{activeRecipe.summary}</Typography.Text>

                  <Card size="small" style={{ background: "var(--bg-surface, #FFFDF9)", borderColor: "var(--border, #E6DDD0)" }}>
                    <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                      Ingredients
                    </Typography.Text>
                    <ul style={{ paddingLeft: 20, margin: 0, lineHeight: 1.75 }}>
                      {activeRecipe.ingredients.map((item) => (
                        <li key={item.name}>
                          <strong>
                            {formatScaledAmount(item.amount, activeRecipe.baseServings, servings)} {item.unit}
                          </strong>{" "}
                          {item.name}
                        </li>
                      ))}
                    </ul>
                  </Card>

                  <Card size="small" style={{ background: "var(--bg-surface, #FFFDF9)", borderColor: "var(--border, #E6DDD0)" }}>
                    <Typography.Text strong style={{ display: "block", marginBottom: 6 }}>
                      Preparation Steps
                    </Typography.Text>
                    <ol style={{ paddingLeft: 20, margin: 0, lineHeight: 1.75 }}>
                      {activeRecipe.steps.map((step, idx) => (
                        <li key={idx}>{step}</li>
                      ))}
                    </ol>
                  </Card>
                </>
              )}

              <Input
                aria-label="Search recipes"
                size="large"
                prefix={<SearchOutlined />}
                placeholder="Search recipes or ingredients..."
                value={searchEntry}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchEntry(next);
                  if (next === secretPin) {
                    setSearchEntry("");
                    onUnlock();
                  }
                }}
              />
            </div>
          </div>
        </main>

        {/* Matches AppShell's fixed bottom navigation bar */}
        <nav
          style={{
            position: "fixed",
            bottom: 0,
            left: 0,
            right: 0,
            background: "var(--bottom-nav-bg, #FCFBF8)",
            borderTop: "1px solid var(--border, #E5DFD3)",
            padding: "8px 10px",
            zIndex: 50,
          }}
        >
          <div
            style={{
              maxWidth: 880,
              margin: "0 auto",
              display: "flex",
              justifyContent: "space-around",
              alignItems: "center",
              gap: 2,
            }}
          >
            <Button
              type={recipeTab === "home" ? "primary" : "text"}
              icon={<CompassOutlined />}
              style={{ paddingInline: 4, fontSize: 12 }}
              onClick={() => setRecipeTab("home")}
            >
              Recipes
            </Button>
            <Button
              type={recipeTab === "saved" ? "primary" : "text"}
              icon={<HeartOutlined />}
              style={{ paddingInline: 4, fontSize: 12 }}
              onClick={() => setRecipeTab("saved")}
            >
              Saved
            </Button>
            <Button
              type={recipeTab === "pantry" ? "primary" : "text"}
              icon={<UnorderedListOutlined />}
              style={{ paddingInline: 4, fontSize: 12 }}
              onClick={() => setRecipeTab("pantry")}
            >
              Pantry
            </Button>
            <Button
              type="text"
              icon={<SettingOutlined />}
              style={{ paddingInline: 4, fontSize: 12 }}
              onClick={() => setServings(activeRecipe.baseServings)}
            >
              Reset
            </Button>
          </div>
        </nav>
      </div>
    );
  }

  if (mode === "notes") {
    return (
      <div role="region" aria-label="Quick Notes" style={OVERLAY_STYLE}>
        <Card style={CARD_STYLE}>
          <Space orientation="vertical" style={{ width: "100%" }} size={12}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Quick Notes
              </Typography.Text>
            </div>
            <input
              type="search"
              aria-label="Filter notes"
              placeholder="Filter notes..."
              value={searchEntry}
              onChange={(e) => {
                const next = e.target.value;
                setSearchEntry(next);
                if (next === secretPin) {
                  setSearchEntry("");
                  onUnlock();
                }
              }}
              style={{
                width: "100%",
                padding: "8px 10px",
                borderRadius: 10,
                border: "1px solid var(--border, #E5DFD3)",
                background: "var(--bg-surface, #FFFFFF)",
                color: "var(--ink, #232126)",
                fontSize: 14,
              }}
            />
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={8}
              style={{
                width: "100%",
                padding: 12,
                borderRadius: 12,
                border: "1px solid var(--border, #E5DFD3)",
                background: "var(--bg-subtle, #EFEAE0)",
                fontSize: 14.5,
                lineHeight: 1.5,
                color: "var(--ink, #232126)",
              }}
            />
          </Space>
        </Card>
      </div>
    );
  }

  const pressKey = (k: string) => {
    if (k === "C") {
      setDisplay("0");
      return;
    }
    if (k === "=") {
      if (display === secretPin) {
        setDisplay("0");
        onUnlock();
        return;
      }
      setDisplay(safeEval(display));
      return;
    }
    setDisplay((prev) => (prev === "0" || prev === "Error" ? k : prev + k));
  };

  return (
    <div role="region" aria-label="Standard Calculator" style={OVERLAY_STYLE}>
      <Card style={{ ...CARD_STYLE, maxWidth: 360 }}>
        <Space orientation="vertical" size={14} style={{ width: "100%" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Standard Calculator
            </Typography.Text>
          </div>

          <div
            data-testid="calculator-display"
            style={{
              background: "var(--bg-subtle, #EFEAE0)",
              borderRadius: 12,
              padding: "16px 14px",
              textAlign: "right",
              fontSize: 28,
              fontWeight: 600,
              color: "var(--ink, #232126)",
              overflowX: "auto",
            }}
          >
            {display}
          </div>

          <div className="decoy-calc-grid">
            {KEYS.map((key) => {
              const cls =
                key === "="
                  ? "decoy-calc-key decoy-calc-key--eq"
                  : key === "C"
                    ? "decoy-calc-key decoy-calc-key--clear"
                    : OPERATORS.has(key)
                      ? "decoy-calc-key decoy-calc-key--op"
                      : "decoy-calc-key";
              return (
                <button key={key} type="button" onClick={() => pressKey(key)} className={cls}>
                  {key}
                </button>
              );
            })}
          </div>
        </Space>
      </Card>
    </div>
  );
}
