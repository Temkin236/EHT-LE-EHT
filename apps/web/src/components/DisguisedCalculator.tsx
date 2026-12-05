"use client";

import React, { useMemo, useState } from "react";
import { Button, Card, Select, Space, Typography } from "antd";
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
  prepMinutes: number;
  baseServings: number;
  ingredients: { amount: number; unit: string; name: string }[];
  steps: string[];
}

const RECIPES: RecipeItem[] = [
  {
    id: "misir-wot",
    title: "Spiced Red Lentil Stew (Misir Wot)",
    prepMinutes: 35,
    baseServings: 4,
    ingredients: [
      { amount: 250, unit: "g", name: "split red lentils, rinsed" },
      { amount: 2, unit: "large", name: "red onions, finely diced" },
      { amount: 3, unit: "tbsp", name: "cooking oil or spiced butter" },
      { amount: 2, unit: "tbsp", name: "berbere spice blend" },
      { amount: 3, unit: "cloves", name: "garlic, minced" },
      { amount: 750, unit: "ml", name: "warm water or broth" },
    ],
    steps: [
      "Cook diced onions over medium-low heat for 8 minutes until soft.",
      "Stir in oil, garlic, and berbere paste for 3 minutes.",
      "Add lentils and warm water; simmer covered for 20 minutes until tender.",
    ],
  },
  {
    id: "garlic-pasta",
    title: "Lemon Garlic Herb Pasta",
    prepMinutes: 20,
    baseServings: 2,
    ingredients: [
      { amount: 200, unit: "g", name: "spaghetti or penne pasta" },
      { amount: 3, unit: "tbsp", name: "olive oil" },
      { amount: 4, unit: "cloves", name: "garlic, thinly sliced" },
      { amount: 1, unit: "whole", name: "lemon (zest and juice)" },
      { amount: 20, unit: "g", name: "fresh parsley, chopped" },
    ],
    steps: [
      "Boil pasta in salted water until al dente, saving a splash of pasta water.",
      "Warm olive oil and sauté garlic gently until fragrant.",
      "Toss pasta with lemon, parsley, black pepper, and reserved water.",
    ],
  },
  {
    id: "oat-pancakes",
    title: "Warm Spiced Oat Pancakes",
    prepMinutes: 15,
    baseServings: 2,
    ingredients: [
      { amount: 120, unit: "g", name: "rolled oats, blended fine" },
      { amount: 1, unit: "ripe", name: "banana, mashed" },
      { amount: 180, unit: "ml", name: "milk or oat milk" },
      { amount: 1, unit: "tsp", name: "baking powder" },
      { amount: 0.5, unit: "tsp", name: "ground cinnamon" },
    ],
    steps: [
      "Whisk oat flour, baking powder, and cinnamon in a bowl.",
      "Fold in mashed banana and milk until smooth.",
      "Cook ladles on a lightly oiled skillet for 2 minutes per side.",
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
  background: "#F7F5F0",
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
  background: "#FCFBF8",
  borderColor: "#E5DFD3",
};

/**
 * Full-screen decoy interface sharing the same calm single-card UI across
 * Recipe, Calculator, and Notes content modes without revealing privacy protection.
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

  const visibleRecipes = useMemo(() => {
    const q = searchEntry.trim().toLowerCase();
    if (!q || q === secretPin.toLowerCase()) return RECIPES;
    return RECIPES.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [searchEntry, secretPin]);

  const activeRecipe = useMemo(
    () => visibleRecipes.find((r) => r.id === selectedRecipeId) || visibleRecipes[0] || RECIPES[0],
    [visibleRecipes, selectedRecipeId]
  );

  if (mode === "recipe") {
    return (
      <div role="region" aria-label="Everyday Recipes" style={OVERLAY_STYLE}>
        <Card style={CARD_STYLE}>
          <Space orientation="vertical" size={12} style={{ width: "100%" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                Everyday Recipes
              </Typography.Text>
              <Select
                size="small"
                value={activeRecipe.id}
                onChange={(id) => {
                  const found = RECIPES.find((r) => r.id === id) || RECIPES[0];
                  setSelectedRecipeId(found.id);
                  setServings(found.baseServings);
                }}
                style={{ width: 195 }}
                options={RECIPES.map((r) => ({ value: r.id, label: r.title }))}
              />
            </div>

            <input
              type="search"
              aria-label="Search recipes"
              placeholder="Search recipes..."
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
                border: "1px solid #E5DFD3",
                background: "#FFFFFF",
                fontSize: 14,
              }}
            />

            <div
              style={{
                background: "#EFEAE0",
                borderRadius: 12,
                padding: "12px 14px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Typography.Text strong style={{ fontSize: 15, color: "#232126" }}>
                  {activeRecipe.title}
                </Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {activeRecipe.prepMinutes}m
                </Typography.Text>
              </div>
              <Space size={6} style={{ marginTop: 6 }}>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>Servings:</Typography.Text>
                <Button size="small" onClick={() => setServings((s) => Math.max(1, s - 1))}>-</Button>
                <Typography.Text strong style={{ fontSize: 13 }}>{servings}</Typography.Text>
                <Button size="small" onClick={() => setServings((s) => Math.min(12, s + 1))}>+</Button>
              </Space>
            </div>

            <div style={{ fontSize: 13.5, lineHeight: 1.55, color: "#232126" }}>
              <Typography.Text strong style={{ display: "block", marginBottom: 4 }}>
                Ingredients
              </Typography.Text>
              <ul style={{ paddingLeft: 18, margin: "0 0 10px 0" }}>
                {activeRecipe.ingredients.map((item) => (
                  <li key={item.name}>
                    {formatScaledAmount(item.amount, activeRecipe.baseServings, servings)} {item.unit} {item.name}
                  </li>
                ))}
              </ul>
              <Typography.Text strong style={{ display: "block", marginBottom: 4 }}>
                Steps
              </Typography.Text>
              <ol style={{ paddingLeft: 18, margin: 0 }}>
                {activeRecipe.steps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </div>
          </Space>
        </Card>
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
                border: "1px solid #E5DFD3",
                background: "#FFFFFF",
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
                border: "1px solid #E5DFD3",
                background: "#EFEAE0",
                fontSize: 14.5,
                lineHeight: 1.5,
                color: "#232126",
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

          <div data-testid="calculator-display" className="decoy-calc-display">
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
