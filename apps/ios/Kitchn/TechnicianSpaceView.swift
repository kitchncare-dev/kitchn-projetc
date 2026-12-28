import KitchnCore
import SwiftUI

/// Espace technicien : les demandes proposées, les missions acceptées et le compte.
struct TechnicianSpaceView: View {
  private enum Section { case offers, missions, finances, account }

  let session: AppSession
  let account: Account
  @State private var presence: Presence
  /// Partage la position pendant un trajet, quel que soit l'onglet à l'écran
  @State private var tracker: TravelTracker
  @State private var section = Section.offers
  /// Mission ouverte
  @State private var openMissions: [String] = []
  @Environment(\.scenePhase) private var scenePhase

  init(session: AppSession, account: Account) {
    self.session = session
    self.account = account
    _presence = State(initialValue: Presence(session: session))
    _tracker = State(
      initialValue: TravelTracker(session: session, locator: PhoneLocator.current))
  }

  var body: some View {
    TabView(selection: $section) {
      Tab("Propositions", systemImage: "tray", value: Section.offers) {
        NavigationStack {
          OfferListView(
            session: session, presence: presence,
            teamID: account.organizations.first(where: \.managesTeam)?.id
          ) { missionID in
            openMissions = missionID.map { [$0] } ?? []
            section = .missions
          }
        }
      }
      Tab("Missions", systemImage: "wrench.and.screwdriver", value: Section.missions) {
        NavigationStack(path: $openMissions) {
          MissionListView(session: session, tracker: tracker)
        }
      }
      Tab("Finances", systemImage: "eurosign.circle", value: Section.finances) {
        NavigationStack { FinanceView(session: session, side: .technician) }
      }
      Tab("Compte", systemImage: "person.crop.circle", value: Section.account) {
        AccountView(session: session, account: account, isTechnician: true)
      }
    }
    .task(id: scenePhase == .active) {
      guard scenePhase == .active else { return }
      await tracker.resume()
      await presence.follow()
    }
    // Déconnexion : plus aucune position ne part
    .onDisappear { tracker.stop() }
  }
}
