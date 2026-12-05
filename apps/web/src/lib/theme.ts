import type { ThemeConfig } from "antd";

/**
 * Custom Ant Design theme adhering to UX-7:
 * Soft neutral palette (no pure #000000 or #ffffff), calm supportive tones,
 * and mobile-first touch-friendly sizing (UX-2, UX-6).
 */
export const ehitTheme: ThemeConfig = {
  token: {
    colorPrimary: "#5B3E6B",
    colorInfo: "#3D6B5E",
    colorSuccess: "#3D6B5E",
    colorWarning: "#A66A2C",
    colorError: "#9E3B42",
    colorBgBase: "#F7F5F0",
    colorBgContainer: "#FCFBF8",
    colorBgElevated: "#FCFBF8",
    colorTextBase: "#232126",
    colorTextSecondary: "#5A5660",
    colorBorder: "#E5DFD3",
    colorBorderSecondary: "#EFEAE0",
    borderRadius: 12,
    borderRadiusLG: 16,
    controlHeight: 44,
    controlHeightLG: 50,
    fontFamily:
      'var(--font-geist-sans), "Noto Sans Ethiopic", "Nyala", "Abyssinica SIL", system-ui, -apple-system, sans-serif',
    boxShadowSecondary: "0 4px 16px rgba(35, 33, 38, 0.06)",
  },
  components: {
    Button: {
      fontWeight: 600,
    },
    Card: {
      paddingLG: 20,
    },
  },
};

