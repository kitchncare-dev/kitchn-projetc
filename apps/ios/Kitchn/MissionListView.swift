import KitchnCore
import SwiftUI

/// Missions du technicien : en cours ou terminées.
struct MissionListView: View {
  private struct Following: Equatable {
    let showsPast: Bool
    let isActive: Bool
  }

  private let session: AppSession
  private let tracker: TravelTracker
  @State private var list: MissionList
  @State private var past: PastMissionList
  @State private var showsPast = false
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, tracker: TravelTracker) {
    self.session = session
    self.tracker = tracker
    _list = State(initialValue: MissionList(session: session))
    _past = State(initialValue: PastMissionList(session: session))
  }

  var body: some View {
    Screen {
      Tabs(
        "Afficher les missions", selection: $showsPast,
        options: [false, true]
      ) { $0 ? "Terminées" : "En cours" }
      placeholder
      if showsPast {
        pastMissions
      } else if case .loaded(let missions, let warning) = list.state {
        if let warning { WarningRow(message: warning) }
        ForEach(missions) { mission in
          Section {
            NavigationLink(value: mission.id) { MissionRow(mission: mission) }
              .buttonStyle(.open)
          }
        }
      }
    }
    .background(Color(.paper))
    .navigationTitle("Missions")
    .navigationDestination(for: String.self) {
      MissionView(session: session, tracker: tracker, missionID: $0)
    }
    .refreshable { await refresh() }
    .task(id: Following(showsPast: showsPast, isActive: scenePhase == .active)) {
      guard scenePhase == .active else { return }
      if showsPast { await past.refresh() } else { await list.follow() }
    }
  }

  private func refresh() async {
    if showsPast { await past.refresh() } else { await list.refresh() }
  }

  @ViewBuilder private var pastMissions: some View {
    if case .loaded(let content) = past.state {
      if let warning = content.warning { WarningRow(message: warning) }
      ForEach(content.missions) { mission in
        Section {
          NavigationLink {
            PastMissionView(session: session, mission: mission)
          } label: {
            PastMissionRow(mission: mission)
          }
          .buttonStyle(.open)
        }
      }
      if content.hasMore {
        ProgressView()
          .accessibilityLabel("Chargement de la suite")
          .frame(maxWidth: .infinity)
          .bare()
          .task(id: content.missions.count) { await past.loadMore() }
      }
    }
  }

  @ViewBuilder private var placeholder: some View {
    if showsPast { pastPlaceholder } else { currentPlaceholder }
  }

  @ViewBuilder private var pastPlaceholder: some View {
    switch past.state {
    case .loading:
      LoadingView()
    case .loaded(let content) where content.missions.isEmpty:
      EmptyState(
        "Aucune mission terminée", icon: "wrench.and.screwdriver",
        message: "Celles que vous clôturez resteront ici : rapport, devis et messages.")
    case .loaded:
      EmptyView()
    case .failed(let message):
      LoadFailure(message: message) { await past.refresh() }
    }
  }

  @ViewBuilder private var currentPlaceholder: some View {
    switch list.state {
    case .loading:
      LoadingView()
    case .loaded(let missions, _) where missions.isEmpty:
      EmptyState(
        "Aucune mission en cours", icon: "wrench.and.screwdriver",
        message: "Les demandes que vous acceptez apparaîtront ici.")
    case .loaded:
      EmptyView()
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
    }
  }
}

private struct PastMissionRow: View {
  let mission: PastMission

  var body: some View {
    VStack(alignment: .leading, spacing: 12) {
      CardHeading(name: mission.equipmentName)
      if let outcome = mission.outcome { Pill(outcome, tone: .success) }
      VStack(alignment: .leading, spacing: 2) {
        Text(mission.completed)
        Text(mission.place.summary)
      }
      .font(.meta)
      .foregroundStyle(Color(.inkMuted))
    }
    .accessibilityElement(children: .combine)
  }
}

private struct MissionRow: View {
  let mission: Mission

  var body: some View {
    let step = mission.step()
    VStack(alignment: .leading, spacing: 12) {
      CardHeading(name: mission.equipment.name)
      Pill(step.label, tone: step.needsAction ? .action : .neutral)
      VStack(alignment: .leading, spacing: 2) {
        Text(mission.place.summary)
        Text(mission.urgency.label)
      }
      .font(.meta)
      .foregroundStyle(Color(.inkMuted))
    }
    .accessibilityElement(children: .combine)
  }
}
