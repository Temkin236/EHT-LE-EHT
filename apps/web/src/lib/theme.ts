import { theme as antdTheme, type ThemeConfig } from "antd";
import type { ThemeId } from "./storage";

export interface EhitThemeMeta {
  id: ThemeId;
  name: string;
  note: string;
  dark: boolean;
  swatches: [string, string, string];
  palette: {
    primary: string;
    primaryHover: string;
    primaryActive: string;
    info: string;
    infoBg: string;
    infoBorder: string;
    success: string;
    successBg: string;
    successBorder: string;
    warning: string;
    warningBg: string;
    warningBorder: string;
    error: string;
    errorBg: string;
    errorBorder: string;
    bgBase: string;
    bgContainer: string;
    bgElevated: string;
    fillAlter: string;
    fillSecondary: string;
    textBase: string;
    textSecondary: string;
    textTertiary: string;
    border: string;
    borderSecondary: string;
    btnDefaultBg: string;
    btnDefaultBorder: string;
    btnDefaultColor: string;
    primaryBtnText?: string;
    segmentedTrack: string;
    segmentedSelectedBg: string;
    segmentedSelectedColor: string;
    optionSelectedBg: string;
  };
}

export const EHIT_THEMES: EhitThemeMeta[] = [
  {
    id: "linen",
    name: "Linen & Plum",
    note: "Warm ivory & deep mulberry",
    dark: false,
    swatches: ["#FAF7F2", "#5B2E5E", "#B85335"],
    palette: {
      primary: "#5B2E5E",
      primaryHover: "#49234B",
      primaryActive: "#3B1B3D",
      info: "#2D6050",
      infoBg: "#EEF3F0",
      infoBorder: "#C8DDD2",
      success: "#2D6050",
      successBg: "#EAF2EE",
      successBorder: "#C2D9CD",
      warning: "#9E6621",
      warningBg: "#FBF4E8",
      warningBorder: "#EAD4AE",
      error: "#9E2F36",
      errorBg: "#F9EAEB",
      errorBorder: "#E8C3C6",
      bgBase: "#FAF7F2",
      bgContainer: "#FFFDF9",
      bgElevated: "#FFFDF9",
      fillAlter: "#F4EFE6",
      fillSecondary: "#F2ECE2",
      textBase: "#1F1B20",
      textSecondary: "#635B64",
      textTertiary: "#8C828C",
      border: "#E6DDD0",
      borderSecondary: "#EFE8DC",
      btnDefaultBg: "#FFFDF9",
      btnDefaultBorder: "#DED3C3",
      btnDefaultColor: "#1F1B20",
      segmentedTrack: "#EFE8DC",
      segmentedSelectedBg: "#FFFDF9",
      segmentedSelectedColor: "#1F1B20",
      optionSelectedBg: "#F2E9F2",
    },
  },
  {
    id: "sage",
    name: "Sage & Sand",
    note: "Calm botanical mineral paper",
    dark: false,
    swatches: ["#F4F6F3", "#235347", "#A65E3A"],
    palette: {
      primary: "#235347",
      primaryHover: "#1B4238",
      primaryActive: "#14332B",
      info: "#235347",
      infoBg: "#E8F0EC",
      infoBorder: "#C2D7CD",
      success: "#235347",
      successBg: "#E6F0EB",
      successBorder: "#BED6CA",
      warning: "#996420",
      warningBg: "#FBF3E6",
      warningBorder: "#E7D1AB",
      error: "#9B3338",
      errorBg: "#F9EAEB",
      errorBorder: "#E6C1C4",
      bgBase: "#F4F6F3",
      bgContainer: "#FCFDFB",
      bgElevated: "#FCFDFB",
      fillAlter: "#ECEFEA",
      fillSecondary: "#E7ECE7",
      textBase: "#1B221F",
      textSecondary: "#56615B",
      textTertiary: "#7F8A84",
      border: "#DCE3DC",
      borderSecondary: "#E7ECE7",
      btnDefaultBg: "#FCFDFB",
      btnDefaultBorder: "#CAD4CC",
      btnDefaultColor: "#1B221F",
      segmentedTrack: "#E5EBE5",
      segmentedSelectedBg: "#FCFDFB",
      segmentedSelectedColor: "#1B221F",
      optionSelectedBg: "#E6F0EC",
    },
  },
  {
    id: "clay",
    name: "Warm Clay",
    note: "Sunlit parchment & terracotta",
    dark: false,
    swatches: ["#FBF5EE", "#9A3F2B", "#3A5A4E"],
    palette: {
      primary: "#9A3F2B",
      primaryHover: "#803221",
      primaryActive: "#69281A",
      info: "#3A5A4E",
      infoBg: "#EDF2EF",
      infoBorder: "#C9D8D0",
      success: "#3A5A4E",
      successBg: "#EAF1ED",
      successBorder: "#C3D6CC",
      warning: "#9B651D",
      warningBg: "#FCF3E4",
      warningBorder: "#EAD0A8",
      error: "#9E2B33",
      errorBg: "#F9EAEB",
      errorBorder: "#E6C1C4",
      bgBase: "#FBF5EE",
      bgContainer: "#FFFDF9",
      bgElevated: "#FFFDF9",
      fillAlter: "#F4EAE0",
      fillSecondary: "#EFE3D6",
      textBase: "#241B18",
      textSecondary: "#6A5A53",
      textTertiary: "#93827A",
      border: "#E9D9CA",
      borderSecondary: "#F1E5D9",
      btnDefaultBg: "#FFFDF9",
      btnDefaultBorder: "#DFCCB9",
      btnDefaultColor: "#241B18",
      segmentedTrack: "#EFE3D6",
      segmentedSelectedBg: "#FFFDF9",
      segmentedSelectedColor: "#241B18",
      optionSelectedBg: "#F8E9E4",
    },
  },
  {
    id: "evening",
    name: "Evening Ink",
    note: "Low-glare dark sanctuary",
    dark: true,
    swatches: ["#161417", "#C79CC8", "#DF866B"],
    palette: {
      primary: "#C79CC8",
      primaryHover: "#D5B1D6",
      primaryActive: "#B686B7",
      info: "#7EB8A4",
      infoBg: "#1F2B27",
      infoBorder: "#324942",
      success: "#7EB8A4",
      successBg: "#1E2B26",
      successBorder: "#314940",
      warning: "#D9A45B",
      warningBg: "#2C241A",
      warningBorder: "#4B3B25",
      error: "#DF7379",
      errorBg: "#2E1E20",
      errorBorder: "#523236",
      bgBase: "#161417",
      bgContainer: "#201D22",
      bgElevated: "#252128",
      fillAlter: "#2A252D",
      fillSecondary: "#2F2A33",
      textBase: "#EFE9E1",
      textSecondary: "#B1A7B3",
      textTertiary: "#857C88",
      border: "#342E38",
      borderSecondary: "#2B262F",
      btnDefaultBg: "#252128",
      btnDefaultBorder: "#453D4B",
      btnDefaultColor: "#EFE9E1",
      primaryBtnText: "#19141B",
      segmentedTrack: "#29242C",
      segmentedSelectedBg: "#362F3A",
      segmentedSelectedColor: "#EFE9E1",
      optionSelectedBg: "#382A3B",
    },
  },
];

export function getEhitThemeConfig(themeId: ThemeId): ThemeConfig {
  const meta = EHIT_THEMES.find((item) => item.id === themeId) || EHIT_THEMES[0];
  const p = meta.palette;
  return {
    algorithm: meta.dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: p.primary,
      colorPrimaryHover: p.primaryHover,
      colorPrimaryActive: p.primaryActive,
      colorInfo: p.info,
      colorInfoBg: p.infoBg,
      colorInfoBorder: p.infoBorder,
      colorSuccess: p.success,
      colorSuccessBg: p.successBg,
      colorSuccessBorder: p.successBorder,
      colorWarning: p.warning,
      colorWarningBg: p.warningBg,
      colorWarningBorder: p.warningBorder,
      colorError: p.error,
      colorErrorBg: p.errorBg,
      colorErrorBorder: p.errorBorder,
      colorBgBase: p.bgBase,
      colorBgLayout: p.bgBase,
      colorBgContainer: p.bgContainer,
      colorBgElevated: p.bgElevated,
      colorFillAlter: p.fillAlter,
      colorFillSecondary: p.fillSecondary,
      colorTextBase: p.textBase,
      colorTextSecondary: p.textSecondary,
      colorTextTertiary: p.textTertiary,
      colorBorder: p.border,
      colorBorderSecondary: p.borderSecondary,
      borderRadius: 10,
      borderRadiusLG: 14,
      borderRadiusSM: 8,
      controlHeight: 42,
      controlHeightLG: 48,
      fontFamily:
        'var(--font-sans), var(--font-ethiopic), "Nyala", "Abyssinica SIL", system-ui, -apple-system, sans-serif',
      boxShadow: meta.dark ? "0 1px 2px rgba(0, 0, 0, 0.3)" : "0 1px 2px rgba(31, 27, 32, 0.04)",
      boxShadowSecondary: meta.dark
        ? "0 10px 28px rgba(0, 0, 0, 0.45)"
        : "0 8px 24px rgba(31, 27, 32, 0.06)",
    },
    components: {
      Button: {
        fontWeight: 600,
        primaryShadow: "none",
        defaultShadow: "none",
        defaultBg: p.btnDefaultBg,
        defaultBorderColor: p.btnDefaultBorder,
        defaultColor: p.btnDefaultColor,
        ...(p.primaryBtnText ? { primaryColor: p.primaryBtnText } : {}),
      },
      Card: {
        paddingLG: 22,
        colorBgContainer: p.bgContainer,
        colorBorderSecondary: p.border,
      },
      Input: {
        colorBgContainer: p.bgContainer,
        activeBorderColor: p.primary,
        hoverBorderColor: p.border,
        activeShadow: meta.dark
          ? "0 0 0 2px rgba(199, 156, 200, 0.18)"
          : "0 0 0 2px rgba(91, 46, 94, 0.1)",
      },
      Select: {
        colorBgContainer: p.bgContainer,
        optionSelectedBg: p.optionSelectedBg,
      },
      Segmented: {
        trackBg: p.segmentedTrack,
        itemSelectedBg: p.segmentedSelectedBg,
        itemSelectedColor: p.segmentedSelectedColor,
        itemColor: p.textSecondary,
        trackPadding: 4,
      },
      Alert: {
        borderRadiusLG: 12,
      },
      Tag: {
        borderRadiusSM: 6,
      },
      Tabs: {
        inkBarColor: p.primary,
        itemSelectedColor: p.primary,
        itemActiveColor: p.primaryHover,
      },
      Modal: {
        contentBg: p.bgContainer,
        headerBg: p.bgContainer,
      },
    },
  };
}
