import { useColorScheme } from 'react-native';

const light = {
  bg: '#F4F7F6', card: '#FFFFFF', text: '#10201F', muted: '#4A5C5A',
  primary: '#0B6B66', onPrimary: '#FFFFFF', border: '#CBD8D6',
  danger: '#B3261E', onDanger: '#FFFFFF', warn: '#8A5A00', doctor: '#B24A00', ok: '#1B6E3A', warnBg: '#FFF4DB',
};
const dark = {
  bg: '#0E1716', card: '#16221F', text: '#EAF3F1', muted: '#A3B7B4',
  primary: '#4FC3BB', onPrimary: '#06201E', border: '#2B3D3A',
  danger: '#FF8A80', onDanger: '#2B0000', warn: '#F2C066', doctor: '#FFB27A', ok: '#7FD39B', warnBg: '#2B2410',
};

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
