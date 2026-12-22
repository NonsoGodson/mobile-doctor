import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { vitalsApi } from '../api/vitals';
import { Chip } from '../components/Chip';
import { StatusBadge } from '../components/StatusBadge';
import { confirmAction } from '../components/confirm';
import { Body, Button, ErrorText } from '../components/ui';
import { useTheme } from '../theme';
import { useUnits } from '../vitals/prefs';
import { META, TYPE_ORDER, Vital, VitalType, contextLabel, formatVital, sourceLabel } from '../vitals/types';

export default function HistoryScreen({ navigation, route }: any) {
  const t = useTheme();
  const units = useUnits((s) => s.units);
  const loadUnits = useUnits((s) => s.load);
  const [filter, setFilter] = useState<VitalType | undefined>(route.params?.type);
  const [items, setItems] = useState<Vital[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (reset: boolean, before: string | null) => {
      setLoading(true);
      setError(null);
      try {
        const r = await vitalsApi.list({ type: filter, before });
        setItems((cur) => (reset ? r.items : [...cur, ...r.items]));
        setNext(r.nextBefore);
      } catch (e: any) {
        setError(e?.message ?? 'Could not load your readings');
      } finally {
        setLoading(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    loadUnits();
  }, [loadUnits]);

  useEffect(() => {
    const refresh = () => fetchPage(true, null);
    refresh();
    return navigation.addListener('focus', refresh);
  }, [fetchPage, navigation]);

  async function remove(v: Vital) {
    if (!(await confirmAction('Delete this reading?', `${META[v.type].label}: ${formatVital(v, units[v.type])}`))) return;
    try {
      await vitalsApi.remove(v.id);
      setItems((cur) => cur.filter((x) => x.id !== v.id));
    } catch (e: any) {
      setError(e?.message ?? 'Could not delete this reading');
    }
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }} edges={['bottom', 'left', 'right']}>
      <FlatList
        data={items}
        keyExtractor={(v) => v.id}
        contentContainerStyle={{ padding: 20, gap: 12, alignSelf: 'center', width: '100%', maxWidth: 480 }}
        onEndReachedThreshold={0.4}
        onEndReached={() => next && !loading && fetchPage(false, next)}
        refreshing={loading && items.length === 0}
        onRefresh={() => fetchPage(true, null)}
        ListHeaderComponent={
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label="All" selected={!filter} onPress={() => setFilter(undefined)} />
              {TYPE_ORDER.map((k) => (
                <Chip key={k} label={META[k].label} selected={filter === k} onPress={() => setFilter(k)} />
              ))}
            </View>
            <ErrorText>{error}</ErrorText>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color={t.primary} accessibilityLabel="Loading" />
          ) : (
            <View style={{ gap: 12 }}>
              <Body>No readings yet.</Body>
              <Button label="Add your first reading" onPress={() => navigation.navigate('AddVital', { type: filter })} />
            </View>
          )
        }
        renderItem={({ item }) => {
          const ctx = contextLabel(item.type, item.context);
          return (
            <View
              accessible
              style={{ backgroundColor: t.card, borderColor: t.border, borderWidth: 1, borderRadius: 12, padding: 16, gap: 4 }}
            >
              <Text style={{ color: t.muted, fontSize: 14 }}>{META[item.type].label}</Text>
              <Text style={{ color: t.text, fontSize: 22, fontWeight: '700' }}>{formatVital(item, units[item.type])}</Text>
              {item.assessment ? <StatusBadge level={item.assessment.level} /> : null}
              <Text style={{ color: t.muted, fontSize: 14 }}>
                {new Date(item.measuredAt).toLocaleString()}
                {ctx ? `, ${ctx.toLowerCase()}` : ''}
              </Text>
              {sourceLabel(item.source, item.quality) ? (
                <Text style={{ color: t.muted, fontSize: 13 }}>{sourceLabel(item.source, item.quality)}</Text>
              ) : null}
              {item.note ? <Text style={{ color: t.text, fontSize: 15 }}>{item.note}</Text> : null}
              <View style={{ marginTop: 8 }}>
                <Button label="Delete" variant="danger" onPress={() => remove(item)} />
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}
