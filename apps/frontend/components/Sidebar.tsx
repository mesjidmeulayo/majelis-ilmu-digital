
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router, useGlobalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQueryClient } from '@tanstack/react-query';
import { useColors } from '@/hooks/useColors';
import { fonts } from '@/constants/colors';
import { SIDEBAR_COLLAPSED_WIDTH, SIDEBAR_WIDTH } from '@/constants/layout';
import { coinTurnAt, DURATION, EASE_OUT } from '@/constants/motion';
import { hijriYear } from '@/lib/hijri';
import {
  narrowInkAt,
  setSidebarCollapsed,
  sidebarWidthAt,
  useSidebarCollapsed,
  useSidebarPhase,
  useSidebarProgress,
  wideInkAt,
} from '@/hooks/useSidebarCollapsed';
import { withAlpha } from '@/lib/color';
import { tapHaptic } from '@/lib/haptics';
import { confirmDestructive } from '@/lib/notice';
import { isHovered } from '@/lib/web';
import { landmark } from '@/lib/semantics';
import { railSectionLabel } from '@/lib/rail-search';
import { useAuth } from '@/lib/auth/context';
import { openAuthSheet } from '@/lib/authSheet';
import { SearchField } from '@/components/SearchField';
import { Placeholder, PlaceholderLine } from '@/components/Placeholder';
import { AnsariMarkBrass } from '@/components/AnsariMarkBrass';
import { PressableScale } from '@/components/PressableScale';
import { SwipeToReveal } from '@/components/SwipeToReveal';
import {
  getListConversationsQueryKey,
  useDeleteConversation,
  useListConversations,
  type Conversation,
} from '@/lib/api';
import React, { useMemo, useState, type ComponentProps } from 'react';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { RADIUS, rounded } from '@/constants/radius';
import { ANSARI_MARK_EMBLEM_HEIGHT } from '@/constants/ansariMark';

const RAIL_PAD = 15;

const RAIL_PLACEHOLDER_TITLES = [
  '84%',
  '61%',
  '73%',
  '48%',
  '79%',
  '56%',
] as const;

const ICON_COLUMN = SIDEBAR_COLLAPSED_WIDTH - RAIL_PAD * 2;

const CONTENT_WIDTH = SIDEBAR_WIDTH - RAIL_PAD * 2;

const RAIL_TOP = 22;
const MARK_HEIGHT = ANSARI_MARK_EMBLEM_HEIGHT;

const TOGGLE_TOP = RAIL_TOP + (MARK_HEIGHT - ICON_COLUMN) / 2;

const RAIL_FOOT = 20;

const NEW_QUESTION_GLYPH = 16;

const COMPACT_FIELD_HEIGHT = 32;

const DORMANT: ViewProps = {
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
  'aria-hidden': true,
};

const UNTOUCHABLE: ViewStyle = { pointerEvents: 'none' };

const DRAWER_PHASE = {
  wideLit: true,
  wideLive: true,
  narrowLit: false,
  narrowLive: false,
} as const;

export function Sidebar({
  drawer = false,
  onNavigate,
  style,
  nativeID,
}: {
  drawer?: boolean;
  style?: ComponentProps<typeof Animated.View>['style'];
  onNavigate?: () => void;
  nativeID?: string;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { id, q } = useGlobalSearchParams<{ id?: string; q?: string }>();
  const activeConversationId = typeof id === 'string' ? id : undefined;
  const activeTitle = typeof q === 'string' ? q : undefined;
  const queryClient = useQueryClient();
  const { status, session, isGuest, logout } = useAuth();
  const hasRealAccount = status === 'signedIn' && !isGuest;
  const [query, setQuery] = useState('');
  const [hovered, setHovered] = useState<string | null>(null);
  const [actionFocused, setActionFocused] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);

  const conversationsQuery = useListConversations();
  const deleteConversation = useDeleteConversation({
    mutation: {
      onSuccess: () =>
        queryClient.invalidateQueries({
          queryKey: getListConversationsQueryKey(),
        }),
    },
  });

  const conversations = useMemo(() => {
    const all = [...(conversationsQuery.data ?? [])];
    if (
      activeConversationId &&
      activeTitle &&
      !all.some((conversation) => conversation.id === activeConversationId)
    ) {
      all.unshift({
        id: activeConversationId,
        title: activeTitle,
        preview: '',
        updatedAt: new Date().toISOString(),
      } as Conversation);
    }
    const needle = query.trim().toLocaleLowerCase();
    if (!needle) return all;
    return all.filter(
      (conversation) =>
        conversation.title.toLocaleLowerCase().includes(needle) ||
        conversation.preview.toLocaleLowerCase().includes(needle),
    );
  }, [conversationsQuery.data, query, activeConversationId, activeTitle]);

  const confirmDelete = (conversation: Conversation) => {
    tapHaptic();
    confirmDestructive(
      'Delete conversation?',
      conversation.title,
      'Delete',
      () => deleteConversation.mutate({ conversationId: conversation.id }),
    );
  };

  const goToLogin = () => {
    if (onNavigate) {
      onNavigate();
      setTimeout(() => openAuthSheet('login'), DURATION.exit);
    } else {
      openAuthSheet('login');
    }
  };

  const signOut = async () => {
    onNavigate?.();
    router.replace('/');
    await logout();
  };

  const openDeleteAccount = () => {
    onNavigate?.();
    router.push('/delete-account');
  };

  const accountName =
    [session?.firstName, session?.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' ') || 'Signed in';

  const year = useMemo(() => hijriYear(new Date()), []);

  const collapsed = useSidebarCollapsed();
  const progress = useSidebarProgress();
  const glintable = Platform.OS === 'web';
  const railPhase = useSidebarPhase();
  const phase = drawer ? DRAWER_PHASE : railPhase;

  const railStyle = useAnimatedStyle(() => ({
    width: sidebarWidthAt(progress.get()),
  }));

  const reveal = useSharedValue(0);
  const summonToggle = (near: boolean) => {
    reveal.set(
      withTiming(near ? 1 : 0, { duration: DURATION.state, easing: EASE_OUT }),
    );
  };

  const markStyle = useAnimatedStyle(() => {
    const p = progress.get();
    const coin = coinTurnAt(p);
    return {
      opacity: 1 - narrowInkAt(p) * reveal.get(),
      transform: [
        { perspective: coin.perspective },
        { rotateY: `${coin.degrees}deg` },
      ],
      ...(glintable
        ? {
            filter: `brightness(${coin.brightness}) contrast(${coin.contrast})`,
          }
        : null),
    } as unknown as ViewStyle;
  });

  const toggleStyle = useAnimatedStyle(() => ({
    opacity: reveal.get(),
  }));

  const wideFade = useAnimatedStyle(() => ({
    opacity: wideInkAt(progress.get()),
  }));
  const narrowFade = useAnimatedStyle(() => ({
    opacity: narrowInkAt(progress.get()),
  }));

  const wideDormant = phase.wideLive ? null : DORMANT;
  const narrowDormant = phase.narrowLive ? null : DORMANT;
  const wideUntouchable = phase.wideLive ? null : UNTOUCHABLE;
  const narrowUntouchable = phase.narrowLive ? null : UNTOUCHABLE;

  const glass = drawer
    ? { backgroundColor: colors.sheet }
    : Platform.OS === 'web'
      ? ({
          backdropFilter: `blur(26px) ${colors.glassFilter}`,
          WebkitBackdropFilter: `blur(26px) ${colors.glassFilter}`,
          backgroundColor: colors.glassWashClear,
          willChange: 'backdrop-filter',
          backfaceVisibility: 'hidden',
        } as unknown as ViewStyle)
      : { backgroundColor: withAlpha(colors.surface, 0.9) };

  const footerLink = (label: string, onPress: () => void, testID: string) => (
    <PressableScale
      onPress={() => {
        onNavigate?.();
        onPress();
      }}
      accessibilityRole="button"
      testID={testID}
      style={(state) => [
        styles.footerLink,
        { opacity: state.pressed ? 0.5 : isHovered(state) ? 1 : 0.68 },
      ]}
    >
      <Text style={[styles.footerLinkText, { color: colors.foreground }]}>
        {label}
      </Text>
    </PressableScale>
  );

  const separator = (
    <Text style={[styles.footerLinkText, { color: colors.mutedForeground }]}>
      ·
    </Text>
  );

  const toggle = (
    <Animated.View style={[styles.railToggle, toggleStyle]}>
      <PressableScale
        onPress={() => setSidebarCollapsed(!collapsed)}
        onFocus={() => summonToggle(true)}
        onBlur={() => summonToggle(false)}
        accessibilityRole="button"
        accessibilityLabel={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        testID="sidebar-toggle"
        style={(state) => [
          styles.iconButtonStacked,
          {
            backgroundColor: withAlpha(
              colors.foreground,
              isHovered(state) ? 0.08 : 0,
            ),
            opacity: state.pressed ? 0.6 : 1,
          },
        ]}
      >
        <Feather name="sidebar" size={17} color={colors.mutedForeground} />
      </PressableScale>
    </Animated.View>
  );

  return (
    <Animated.View
      style={[
        styles.rail,
        glass,
        !drawer && railStyle,
        {
          borderRightColor: drawer ? colors.border : colors.glassRim,
        },
        style,
      ]}
      nativeID={nativeID}
      {...landmark('navigation', 'Your questions')}
      accessibilityViewIsModal={drawer}
      onPointerEnter={() => summonToggle(true)}
      onPointerLeave={() => summonToggle(false)}
    >
      <View
        style={[
          styles.clip,
          drawer && {
            paddingTop: RAIL_TOP + insets.top,
            paddingBottom: RAIL_FOOT + insets.bottom,
          },
        ]}
      >
        {phase.narrowLit && (
          <Pressable
            onPress={() => setSidebarCollapsed(false)}
            style={[StyleSheet.absoluteFill, styles.expandField]}
            focusable={false}
            {...DORMANT}
          />
        )}

        <Animated.View style={[styles.markSlot, markStyle]} {...DORMANT}>
          <AnsariMarkBrass height={MARK_HEIGHT} />
        </Animated.View>

        <PressableScale
          onPress={() => {
            onNavigate?.();
            router.replace('/');
          }}
          accessibilityRole="button"
          accessibilityLabel="Tanya Majelis Ilmu"
          testID="new-chat-button"
          style={(state) => [
            styles.newQuestion,
            {
              backgroundColor: withAlpha(
                colors.foreground,
                isHovered(state) ? 0.2 : 0.12,
              ),
              opacity: state.pressed ? 0.7 : 1,
            },
          ]}
        >
          <Feather
            name="plus"
            size={16}
            color={colors.foreground}
            style={styles.newQuestionIcon}
          />
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.newQuestionText,
              wideFade,
              { color: colors.foreground },
            ]}
          >
            Tanya Majelis Ilmu
          </Animated.Text>
        </PressableScale>

        <View style={styles.searchSlot}>
          {phase.narrowLit && (
            <Animated.View
              style={[styles.searchNarrow, narrowUntouchable, narrowFade]}
              {...narrowDormant}
            >
              <PressableScale
                onPress={() => setSidebarCollapsed(false)}
                accessibilityRole="button"
                accessibilityLabel="Search questions"
                testID="search-button"
                style={(state) => [
                  styles.iconButtonStacked,
                  {
                    backgroundColor: withAlpha(
                      colors.foreground,
                      isHovered(state) ? 0.08 : 0,
                    ),
                    opacity: state.pressed ? 0.6 : 1,
                  },
                ]}
              >
                <Feather
                  name="search"
                  size={16}
                  color={colors.mutedForeground}
                />
              </PressableScale>
            </Animated.View>
          )}

          {phase.wideLit && (
            <Animated.View
              style={[styles.searchWide, wideUntouchable, wideFade]}
              {...wideDormant}
            >
              <SearchField
                size="compact"
                value={query}
                onChangeText={setQuery}
                placeholder="Search"
                accessibilityLabel="Search questions"
                onClear={() => setQuery('')}
                style={styles.searchFieldReset}
              />
            </Animated.View>
          )}
        </View>

        {phase.wideLit && (
          <Animated.View
            style={[styles.wideColumn, wideUntouchable, wideFade]}
            {...wideDormant}
          >
            <Text
              style={[styles.sectionLabel, { color: colors.mutedForeground }]}
            >
              {railSectionLabel(query)}
            </Text>

            {conversationsQuery.isLoading ? (
              <Placeholder style={[styles.list, styles.listContent]}>
                {RAIL_PLACEHOLDER_TITLES.map((width, index) => (
                  <View key={index} style={styles.row}>
                    <PlaceholderLine width={width} lineHeight={18} />
                  </View>
                ))}
              </Placeholder>
            ) : conversations.length === 0 ? (
              <View style={styles.listState}>
                <Text
                  style={[styles.emptyText, { color: colors.mutedForeground }]}
                >
                  {query.trim()
                    ? 'Nothing matches that yet.'
                    : 'Your questions will collect here.'}
                </Text>
              </View>
            ) : (
              <FlatList
                data={conversations}
                keyExtractor={(conversation: Conversation) => conversation.id}
                style={styles.list}
                contentContainerStyle={styles.listContent}
                showsVerticalScrollIndicator={false}
                keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }: { item: Conversation }) => {
                  const armed =
                    drawer || hovered === item.id || actionFocused === item.id;
                  const lit = hovered === item.id || actionFocused === item.id;
                  const open = item.id === activeConversationId;
                  const gestures = drawer && Platform.OS !== 'web';
                  const swipedOpen = revealed === item.id;
                  const row = (
                    <View
                      style={styles.rowWrap}
                      onPointerEnter={() => setHovered(item.id)}
                      onPointerLeave={() =>
                        setHovered((current) =>
                          current === item.id ? null : current,
                        )
                      }
                    >
                      <PressableScale
                        onPress={() => {
                          if (swipedOpen) {
                            setRevealed(null);
                            return;
                          }
                          onNavigate?.();
                          const target = {
                            pathname: '/chat/[id]' as const,
                            params: { id: item.id },
                          };
                          if (activeConversationId) router.replace(target);
                          else router.push(target);
                        }}
                        onLongPress={
                          gestures ? () => confirmDelete(item) : undefined
                        }
                        accessibilityRole="button"
                        accessibilityLabel={item.title}
                        style={(state) => [
                          styles.row,
                          drawer && styles.rowTouch,
                          {
                            backgroundColor: withAlpha(
                              colors.foreground,
                              open ? 0.09 : lit ? 0.045 : 0,
                            ),
                            opacity: state.pressed ? 0.7 : 1,
                          },
                        ]}
                      >
                        <View
                          style={[
                            styles.rowTitle,
                            titleFade,
                            armed ? titleFadeArmed : titleFadeAtRest,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.rowText,
                              {
                                color: open
                                  ? colors.foreground
                                  : colors.secondaryForeground,
                                fontFamily: open
                                  ? fonts.bodyMedium
                                  : fonts.body,
                              },
                            ]}
                          >
                            {item.title}
                          </Text>
                        </View>
                      </PressableScale>

                      <PressableScale
                        onPress={() => confirmDelete(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${item.title}`}
                        testID={`conversation-actions-${item.id}`}
                        onFocus={() => setActionFocused(item.id)}
                        onBlur={() =>
                          setActionFocused((id) => (id === item.id ? null : id))
                        }
                        style={(state) => [
                          styles.rowAction,
                          {
                            opacity: armed ? 1 : 0,
                            backgroundColor: withAlpha(
                              colors.foreground,
                              isHovered(state) ? 0.1 : 0,
                            ),
                          },
                        ]}
                        pointerEvents={armed ? 'auto' : 'none'}
                      >
                        <Feather
                          name="more-horizontal"
                          size={15}
                          color={colors.mutedForeground}
                        />
                      </PressableScale>
                    </View>
                  );

                  if (!gestures) return row;

                  return (
                    <SwipeToReveal
                      enabled
                      open={swipedOpen}
                      onOpenChange={(next) =>
                        setRevealed((current) =>
                          next ? item.id : current === item.id ? null : current,
                        )
                      }
                      action={{
                        label: 'Delete',
                        accessibilityLabel: `Delete ${item.title}`,
                        onPress: () => {
                          setRevealed(null);
                          confirmDelete(item);
                        },
                      }}
                    >
                      {row}
                    </SwipeToReveal>
                  );
                }}
              />
            )}

            <View style={styles.footer}>
              {hasRealAccount ? (
                <>
                  <Text
                    style={[styles.calloutTitle, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    {accountName}
                  </Text>
                  <Text
                    style={[
                      styles.calloutText,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    Your questions follow you across devices.
                  </Text>

                  <PressableScale
                    onPress={signOut}
                    accessibilityRole="button"
                    testID="sidebar-logout-button"
                    style={(state) => [
                      styles.loginButton,
                      {
                        backgroundColor: withAlpha(
                          colors.foreground,
                          isHovered(state) ? 0.2 : 0.12,
                        ),
                        opacity: state.pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.loginText, { color: colors.foreground }]}
                    >
                      Log out
                    </Text>
                  </PressableScale>
                  <PressableScale
                    onPress={openDeleteAccount}
                    accessibilityRole="link"
                    testID="sidebar-delete-account"
                    style={(state) => [
                      styles.deleteLink,
                      { opacity: state.pressed ? 0.6 : isHovered(state) ? 1 : 0.8 },
                    ]}
                  >
                    <Text
                      style={[styles.deleteText, { color: colors.mutedForeground }]}
                    >
                      Delete account
                    </Text>
                  </PressableScale>
                </>
              ) : (
                <>
                  <Text
                    style={[styles.calloutTitle, { color: colors.foreground }]}
                  >
                    Keep what you&apos;ve learned
                  </Text>
                  <Text
                    style={[
                      styles.calloutText,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    Sign in and your questions stay with you, with their
                    sources attached.
                  </Text>

                  <PressableScale
                    onPress={goToLogin}
                    accessibilityRole="button"
                    testID="sidebar-login-button"
                    style={(state) => [
                      styles.loginButton,
                      {
                        backgroundColor: withAlpha(
                          colors.foreground,
                          isHovered(state) ? 0.2 : 0.12,
                        ),
                        opacity: state.pressed ? 0.7 : 1,
                      },
                    ]}
                  >
                    <Text
                      style={[styles.loginText, { color: colors.foreground }]}
                    >
                      Log in
                    </Text>
                  </PressableScale>
                </>
              )}
            </View>

            <View style={[styles.colophon, { borderTopColor: colors.border }]}>
              <View style={styles.colophonRow}>
                <View style={styles.colophonLinks}>
                  {footerLink(
                    'About',
                    () => router.push('/about'),
                    'about-button',
                  )}
                  {separator}
                  {footerLink(
                    'Terms',
                    () => router.push('/terms'),
                    'terms-button',
                  )}
                  {separator}
                  {footerLink(
                    'Privacy',
                    () => router.push('/privacy'),
                    'privacy-button',
                  )}
                </View>
                <Text
                  style={[
                    styles.copyright,
                    { color: withAlpha(colors.mutedForeground, 0.5) },
                  ]}
                >
                  © {year} AH · Majelis Ilmu
                </Text>
              </View>
            </View>
          </Animated.View>
        )}

        {!drawer && toggle}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    width: SIDEBAR_WIDTH,
    zIndex: 30,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  clip: {
    flex: 1,
    alignSelf: 'stretch',
    paddingTop: RAIL_TOP,
    paddingHorizontal: RAIL_PAD,
    paddingBottom: RAIL_FOOT,
    alignItems: 'flex-start',
    overflow: 'hidden',
  },
  markSlot: {
    width: ICON_COLUMN,
    height: MARK_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  railToggle: {
    position: 'absolute',
    top: TOGGLE_TOP,
    right: RAIL_PAD,
  },
  expandField: {
    cursor: 'pointer',
  },
  iconButtonStacked: {
    width: ICON_COLUMN,
    height: ICON_COLUMN,
    alignItems: 'center',
    justifyContent: 'center',
    ...rounded(RADIUS.sm),
    cursor: 'pointer',
  },
  newQuestion: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: ICON_COLUMN,
    paddingLeft: (ICON_COLUMN - NEW_QUESTION_GLYPH) / 2,
    ...rounded(RADIUS.sm),
    overflow: 'hidden',
    cursor: 'pointer',
  },
  newQuestionIcon: {
    flexShrink: 0,
    width: NEW_QUESTION_GLYPH,
    height: NEW_QUESTION_GLYPH,
    lineHeight: NEW_QUESTION_GLYPH,
    textAlign: 'center',
  },
  newQuestionText: {
    fontSize: 13.5,
    fontFamily: fonts.bodyMedium,
    flexShrink: 0,
  },
  searchSlot: {
    alignSelf: 'stretch',
    height: ICON_COLUMN,
    marginTop: 10,
  },
  searchNarrow: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
  searchWide: {
    position: 'absolute',
    left: 0,
    top: (ICON_COLUMN - COMPACT_FIELD_HEIGHT) / 2,
    width: CONTENT_WIDTH,
  },
  searchFieldReset: {
    marginTop: 0,
  },
  wideColumn: {
    width: CONTENT_WIDTH,
    flex: 1,
  },
  sectionLabel: {
    marginTop: 18,
    marginBottom: 6,
    paddingHorizontal: 6,
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bodyMedium,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 8,
  },
  listState: {
    flex: 1,
    paddingTop: 14,
    paddingHorizontal: 6,
  },
  emptyText: {
    fontSize: 12.5,
    lineHeight: 18,
    fontFamily: fonts.body,
  },
  rowWrap: {
    justifyContent: 'center',
  },
  rowTouch: {
    minHeight: 44,
  },
  row: {
    minHeight: 34,
    justifyContent: 'center',
    paddingLeft: 8,
    paddingRight: 8,
    ...rounded(RADIUS.sm),
    cursor: 'pointer',
  },
  rowTitle: {
    alignSelf: 'stretch',
  },
  rowText: {
    fontSize: 13,
    lineHeight: 18,
  },
  rowAction: {
    position: 'absolute',
    right: 4,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    ...rounded(RADIUS.xs),
    cursor: 'pointer',
    ...(Platform.OS === 'web'
      ? ({
          transitionProperty: 'opacity',
          transitionDuration: '160ms',
          transitionTimingFunction: 'ease-out',
        } as object)
      : {}),
  },
  footer: {
    paddingTop: 12,
    paddingBottom: 16,
    paddingHorizontal: 6,
    gap: 3,
  },
  colophon: {
    alignSelf: 'stretch',
    paddingTop: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  colophonRow: {
    alignSelf: 'stretch',
    paddingHorizontal: 6,
  },
  colophonLinks: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  footerLink: {
    paddingVertical: 3,
    cursor: 'pointer',
  },
  copyright: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.body,
  },
  loginButton: {
    marginTop: 10,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 34,
    ...rounded(RADIUS.sm),
    cursor: 'pointer',
  },
  loginText: {
    fontSize: 13,
    fontFamily: fonts.bodyMedium,
  },
  deleteLink: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  deleteText: {
    fontSize: 12,
    fontFamily: fonts.body,
    textDecorationLine: 'underline',
  },
  calloutTitle: {
    fontSize: 12.5,
    lineHeight: 16,
    fontFamily: fonts.bodySemiBold,
  },
  calloutText: {
    fontSize: 11.5,
    lineHeight: 16,
    fontFamily: fonts.body,
  },
  footerLinkText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.bodyMedium,
  },
});

const FADE_CLEAR = 20;
const FADE_LENGTH = 38;

const TITLE_MASK = `linear-gradient(to right, #000 calc(100% - ${
  FADE_CLEAR + FADE_LENGTH
}px), transparent calc(100% - ${FADE_CLEAR}px))`;

const titleFadeArmed =
  Platform.OS === 'web'
    ? ({ maskSize: '100% 100%' } as unknown as ViewStyle)
    : null;

const titleFade =
  Platform.OS === 'web'
    ? ({
        maskImage: TITLE_MASK,
        maskRepeat: 'no-repeat',
        transitionProperty: '-webkit-mask-size, mask-size',
        transitionDuration: '160ms',
        transitionTimingFunction: 'ease-out',
      } as unknown as ViewStyle)
    : null;

const titleFadeAtRest =
  Platform.OS === 'web'
    ? ({
        maskSize: `calc(100% + ${FADE_CLEAR + FADE_LENGTH + 4}px) 100%`,
      } as unknown as ViewStyle)
    : null;
