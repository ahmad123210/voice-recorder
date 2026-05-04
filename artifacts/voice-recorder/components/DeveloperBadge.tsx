import React from 'react';
import { Linking, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';

export default function DeveloperBadge() {
  const colors = useColors();

  return (
    <View style={[styles.container, { borderColor: colors.border }]}>
      <Feather name="code" size={12} color={colors.mutedForeground} />
      <Text style={[styles.text, { color: colors.mutedForeground }]}>
        Developed by{' '}
        <Text style={[styles.name, { color: colors.primary }]}>Ahmad</Text>
      </Text>
      <TouchableOpacity
        onPress={() => Linking.openURL('mailto:knatoura@gmail.com')}
        activeOpacity={0.7}
      >
        <Text style={[styles.email, { color: colors.primary }]}>
          knatoura@gmail.com
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    marginTop: 4,
  },
  text: {
    fontSize: 12,
    fontFamily: 'Inter_400Regular',
  },
  name: {
    fontFamily: 'Inter_600SemiBold',
  },
  email: {
    fontSize: 12,
    fontFamily: 'Inter_500Medium',
    textDecorationLine: 'underline',
  },
});
