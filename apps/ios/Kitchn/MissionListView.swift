import KitchnCore
import SwiftUI

/// Missions en cours du technicien.
struct MissionListView: View {
  private let session: AppSession
  private let tracker: TravelTracker
  @State private var list: MissionList
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, tracker: TravelTracker) {
    self.session = session
    self.tracker = tracker
    _list = State(initialValue: MissionList(session: session))
  }

  var body: some View {
    List {
      if case .loaded(let missions, let warning) = list.state {
        if let warning { WarningRow(message: warning) }
        ForEach(missions) { mission in
          Section {
            NavigationLink(value: mission.id) { MissionRow(mission: mission) }
          }
        }
      }
    }
    .listSectionSpacing(12)
    .scrollContentBackground(.hidden)
    .background(Color(.paper))
    .overlay { placeholder }
    .navigationTitle("Missions")
    .navigationDestination(for: String.self) {
      MissionView(session: session, tracker: tracker, missionID: $0)
    }
    .refreshable { await list.refresh() }
    .task(id: scenePhase == .active) {
      if scenePhase == .active { await list.follow() }
    }
  }

  @ViewBuilder private var placeholder: some View {
    switch list.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .loaded(let missions, _) where missions.isEmpty:
      ContentUnavailableView(
        "Aucune mission en cours", systemImage: "wrench.and.screwdriver",
        description: Text("Les demandes que vous acceptez apparaîtront ici.")
      )
      .allowsHitTesting(false)
    case .loaded:
      EmptyView()
    case .failed(let message):
      LoadFailure(message: message) { await list.refresh() }
    }
  }
}

private struct MissionRow: View {
  let mission: Mission

  var body: some View {
    let step = mission.step()
    VStack(alignment: .leading, spacing: 8) {
      Text(mission.equipment.name)
        .font(.headline)
      Text(step.label)
        .font(.subheadline.weight(.medium))
        .foregroundStyle(step.needsAction ? Color.accentColor : Color(.ink))
      VStack(alignment: .leading, spacing: 2) {
        Text(mission.place.summary)
        Text(mission.urgency.label)
      }
      .font(.subheadline)
      .foregroundStyle(Color(.inkMuted))
    }
    .padding(.vertical, 4)
    .accessibilityElement(children: .combine)
  }
}
