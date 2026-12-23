import React from "react";
import {useClipboard, useViewportSize} from "@mantine/hooks";
import {ActionIcon, AppShell, Box, Burger, Button, Center, Container, Group, NativeSelect, Title, Tooltip, useMantineColorScheme} from "@mantine/core";
import {IconCheck, IconLink, IconMoon, IconSun} from "@tabler/icons-react";
import {getSeedLink, useCardStore} from "../../../modules/state/store.ts";
import SearchSeedInput from "../../searchInput.tsx";
import {GaEvent} from "../../../modules/useGA.ts";
import {themeNames, useBlueprintTheme} from "../../../modules/state/themeProvider.tsx";

export default function Header() {
    const { width } = useViewportSize();
    const start = useCardStore(state => state.applicationState.start)
    const settingsOpened = useCardStore(state => state.applicationState.settingsOpen);
    const toggleSettings = useCardStore(state => state.toggleSettings);
    const navbarHidden = useCardStore(state => state.applicationState.navbarHidden);
    const toggleNavbar = useCardStore(state => state.toggleNavbar);
    const wide = width > 1000;
    const narrowGap = width < 360 ? 6 : 'xs';
    const settingsShown = wide ? !navbarHidden : settingsOpened;

    const outputOpened = useCardStore(state => state.applicationState.asideOpen);
    const toggleOutput = useCardStore(state => state.toggleOutput);
    const { colorScheme, toggleColorScheme } = useMantineColorScheme();
    const { theme: blueprintTheme, setTheme } = useBlueprintTheme();
    const { copied, copy } = useClipboard({ timeout: 1000 });
    return (
        <AppShell.Header>
            <Container fluid h={'100%'}>
                <Group h={'100%'} justify={'space-between'} wrap="nowrap" gap={narrowGap}>
                    <Group flex={1} wrap="nowrap" gap={narrowGap}>
                        <Burger
                            id="settings-panel-toggle"
                            aria-label={settingsShown ? 'Hide settings' : 'Show settings'}
                            opened={settingsShown}
                            onClick={wide ? toggleNavbar : toggleSettings}
                            size="sm"
                        />
                        <Center h={'100%'}>
                            <Group grow>
                                <Box flex={1}>
                                    <Title fz={{ base: 'min(22px, 5.6vw)', sm: 34 }}> Blueprint </Title>
                                </Box>
                            </Group>
                        </Center>
                    </Group>

                    <Group align={'center'} wrap="nowrap" gap={width > 600 ? 'md' : narrowGap}>
                        {width > 600 && start && <Box id="search-input-header"><SearchSeedInput /></Box>}
                        {width > 700 && start && (
                            <Button color={copied ? 'teal' : 'blue'} onClick={() => copy(getSeedLink())}>
                                {copied ? 'Copied url' : 'Copy url'}
                            </Button>
                        )}
                        {width <= 700 && start && (
                            <ActionIcon
                                size="lg"
                                variant="filled"
                                color={copied ? 'teal' : 'blue'}
                                onClick={() => copy(getSeedLink())}
                                aria-label="Copy url"
                            >
                                {copied ? <IconCheck size={18} /> : <IconLink size={18} />}
                            </ActionIcon>
                        )}
                        <NativeSelect
                            id="theme-select"
                            w={{ base: 'min(74px, 18vw)', sm: 'auto' }}
                            aria-label="Theme"
                            size="xs"
                            value={blueprintTheme}
                            onChange={(e) => setTheme(e.currentTarget.value as typeof blueprintTheme)}
                            data={themeNames}
                        />
                        <Tooltip label={colorScheme === 'dark' ? 'Light mode' : 'Dark mode'}>
                            <ActionIcon
                                id="color-scheme-toggle"
                                aria-label="Toggle color scheme"
                                size="sm"
                                variant="default"
                                onClick={() => toggleColorScheme()}
                            >
                                {colorScheme === 'dark' ? <IconSun size={14} /> : <IconMoon size={14} />}
                            </ActionIcon>
                        </Tooltip>
                        <Burger id="side-panel-toggle" opened={outputOpened} onClick={() => {
                            GaEvent('side_panel_toggled')
                            toggleOutput()
                        }} size="sm" />
                    </Group>
                </Group>
            </Container>
        </AppShell.Header>
    )
}
