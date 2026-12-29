// The sidebar example is shared by the gallery, documentation and Studio fixture.
import { useState } from "@rbxts/react";
import { Hula } from "@hula/core";
import { SidebarAvatar, SidebarIcon } from "./SidebarIcon";
import {
	Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader,
	SidebarInset, SidebarMenu, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton,
	SidebarMenuSubItem, SidebarProvider, SidebarTrigger, useSidebar,
} from "./ui/sidebar";

const teams = [
	{ name: "Acme Inc", plan: "Enterprise" },
	{ name: "Acme Corp", plan: "Startup" },
	{ name: "Evil Corp", plan: "Free" },
];
const groups = [
	{ icon: "playground", title: "Playground", links: ["History", "Starred", "Settings"] },
	{ icon: "models", title: "Models", links: ["Genesis", "Explorer", "Quantum"] },
	{ icon: "docs", title: "Documentation", links: ["Introduction", "Get Started", "Tutorials", "Changelog"] },
	{ icon: "settings", title: "Settings", links: ["General", "Team", "Billing", "Limits"] },
] as const;
const actions = [
	["upgrade", "Upgrade to Pro"], ["account", "Account"], ["billing", "Billing"],
	["notifications", "Notifications"], ["logout", "Log out"],
] as const;

export function SidebarDemo() {
	return <SidebarProvider className="library-sidebar" breakpoint={480}><Workspace /></SidebarProvider>;
}

function Workspace() {
	const { open, isMobile, setOpen, setOpenMobile } = useSidebar();
	const compact = !isMobile && !open;
	const [team, setTeam] = useState(0);
	const [section, setSection] = useState("Playground");
	const [page, setPage] = useState("");
	function selectAction(title: string) {
		setPage(title);
		if (isMobile) setOpenMobile(false);
	}

	return (
		<>
			<Sidebar collapsible="icon" aria-label="Workspace">
				<SidebarHeader>
					<button class="workspace-picker" popovertarget="sb-demo-teams" id="sb-demo-team" aria-label="Switch workspace">
						<div class="workspace-logo"><SidebarIcon name="workspace" /></div>
						{!compact && <Identity title={teams[team].name} detail={teams[team].plan} />}
						{!compact && <SidebarIcon name="switch" />}
					</button>
					<div id="sb-demo-teams" popover class={isMobile ? "workspace-popup below" : "workspace-popup beside"}>
						{teams.map((item, index) => (
							<button class="workspace-action" key={item.name} id={`sb-demo-team-${index}`} popovertarget="sb-demo-teams" popovertargetaction="hide"
								onClick={() => { setTeam(index); setPage(""); }}>
								<Identity title={item.name} detail={item.plan} />
							</button>
						))}
					</div>
				</SidebarHeader>
				<SidebarContent>
					<SidebarGroup>
						<SidebarGroupLabel>Platform</SidebarGroupLabel>
						<SidebarMenu>
							{groups.map(({ icon, title, links }) => {
								const expanded = !compact && section === title;
								return (
									<SidebarMenuItem key={title} className="workspace-section">
										<button class="sb-button" id={`sb-demo-${icon}`} aria-label={title} aria-expanded={expanded}
											onClick={() => {
												if (compact) setOpen(true);
												setSection(expanded ? "" : title);
											}}>
											<SidebarIcon name={icon} />
											{!compact && <span class="workspace-name">{title}</span>}
											{!compact && <SidebarIcon name={expanded ? "down" : "right"} />}
										</button>
										{expanded && <SidebarMenuSub>
											{links.map((link) => (
												<SidebarMenuSubItem key={link}>
													<SidebarMenuSubButton id={`sb-demo-${icon}-${link.lower().gsub(" ", "-")[0]}`}
														isActive={page === link} onClick={() => setPage(link)}>{link}</SidebarMenuSubButton>
												</SidebarMenuSubItem>
											))}
										</SidebarMenuSub>}
									</SidebarMenuItem>
								);
							})}
						</SidebarMenu>
					</SidebarGroup>
				</SidebarContent>
				<SidebarFooter>
					<button class="workspace-picker" id="sb-demo-profile" aria-label="Account menu" popovertarget="sb-demo-account-menu">
						<SidebarAvatar />
						{!compact && <Profile />}
						{!compact && <SidebarIcon name="switch" />}
					</button>
					<div class={isMobile ? "workspace-popup above" : "workspace-popup profile"} popover id="sb-demo-account-menu">
						<div class="workspace-user"><SidebarAvatar /><Profile /></div>
						{actions.map(([icon, title]) => (
							<div key={icon}>
								{(icon === "upgrade" || icon === "account" || icon === "logout") && <div class="workspace-line" />}
								<button id={`sb-demo-${icon}`} class="workspace-action"
									popovertarget="sb-demo-account-menu" popovertargetaction="hide" onClick={() => selectAction(title)}>
									<SidebarIcon name={icon} /><span>{title}</span>
								</button>
							</div>
						))}
					</div>
				</SidebarFooter>
			</Sidebar>
			<SidebarInset className="library-inset">
				<div class="workspace-toolbar">
					<SidebarTrigger id="sb-demo-toggle"><SidebarIcon name="panel" /></SidebarTrigger>
					{page !== "" && <span class="workspace-page">{page}</span>}
				</div>
			</SidebarInset>
		</>
	);
}

function Profile() {
	return <Identity title="shadcn" detail="m@example.com" />;
}

function Identity({ title, detail }: { title: string; detail: string }) {
	return (
		<div class="workspace-identity">
			<span class="workspace-name">{title}</span>
			<span class="workspace-detail">{detail}</span>
		</div>
	);
}
