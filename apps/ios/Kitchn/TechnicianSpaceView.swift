import KitchnCore
import SwiftUI

/// Espace technicien : les demandes proposées, les missions acceptées et le compte.
struct TechnicianSpaceView: View {
  private enum Section { case offers, missions, account }

  let session: AppSession
  let account: Account
  @State private var presence: Presence
  @State private var section = Section.offers
  /// Mission ouverte
  @State private var openMissions: [String] = []
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, account: Account) {
    self.session = session
    self.account = account
    _presence = State(initialValue: Presence(session: session))
  }

  var body: some View {
    TabView(selection: $section) {
      Tab("Propositions", systemImage: "tray", value: Section.offers) {
        NavigationStack {
          OfferListView(session: session, presence: presence) { missionID in
            openMissions = missionID.map { [$0] } ?? []
            section = .missions
          }
        }
      }
      Tab("Missions", systemImage: "wrench.and.screwdriver", value: Section.missions) {
        NavigationStack(path: $openMissions) {
          MissionListView(session: session)
        }
      }
      Tab("Compte", systemImage: "person.crop.circle", value: Section.account) {
        AccountView(session: session, account: account)
      }
    }
    .task(id: scenePhase == .active) {
      if scenePhase == .active { await presence.follow() }
    }
  }
}
