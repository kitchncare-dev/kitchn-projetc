import KitchnCore
import SwiftUI

/// Aiguille entre la connexion et l'espace de la personne.
struct RootView: View {
  let session: AppSession
  /// Choix d'une personne qui a les deux espaces, fait depuis son compte
  @AppStorage("space") private var chosen = Space.customer

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .task { await session.start() }
  }

  @ViewBuilder private var content: some View {
    switch session.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .signedOut(let notice):
      SignInView(session: session, notice: notice)
    case .choosingPassword(let account):
      FirstPasswordView(session: session, account: account)
    case .acceptingTerms(let account):
      LegalView(session: session, account: account)
    case .signedIn(let account):
      switch account.spaces.contains(chosen) ? chosen : account.spaces.first {
      case .customer: CustomerSpaceView(session: session, account: account)
      case .technician: TechnicianSpaceView(session: session, account: account)
      case nil: AccountView(session: session, account: account)
      }
    case .failed(let message):
      ContentUnavailableView {
        Label("Connexion impossible", systemImage: "wifi.exclamationmark")
      } description: {
        Text(message)
      } actions: {
        PrimaryButton("Réessayer") { await session.start() }
        Button("Se déconnecter") {
          Task { await session.signOut() }
        }
        .frame(minHeight: 44)
      }
    }
  }
}
