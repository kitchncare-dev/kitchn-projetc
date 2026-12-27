import KitchnCore
import SwiftUI

/// Compte de la personne connectée. Seul écran après la connexion tant que les espaces ne sont pas construits.
struct AccountView: View {
  let session: AppSession
  let account: Account
  @State private var isConfirmingSignOut = false

  var body: some View {
    NavigationStack {
      List {
        Section {
          VStack(alignment: .leading, spacing: 4) {
            Text(account.user.fullName)
              .font(.headline)
            Text(account.user.email)
              .foregroundStyle(Color(.inkMuted))
            if !account.user.emailVerified {
              Text("E-mail non vérifié")
                .font(.subheadline)
                .foregroundStyle(Color.accentColor)
            }
          }
          .accessibilityElement(children: .combine)
        }
        Section("Organisations") {
          if account.organizations.isEmpty {
            Text("Aucune organisation")
              .foregroundStyle(Color(.inkMuted))
          }
          ForEach(account.organizations) { organization in
            VStack(alignment: .leading, spacing: 4) {
              Text(organization.name)
              Text("\(organization.spaceLabel) · \(organization.roleLabel)")
                .font(.subheadline)
                .foregroundStyle(Color(.inkMuted))
            }
            .accessibilityElement(children: .combine)
          }
        }
        Section {
          Button("Se déconnecter", role: .destructive) { isConfirmingSignOut = true }
            .confirmationDialog(
              "Se déconnecter de cet iPhone ?", isPresented: $isConfirmingSignOut,
              titleVisibility: .visible
            ) {
              Button("Se déconnecter", role: .destructive) {
                Task { await session.signOut() }
              }
              Button("Annuler", role: .cancel) {}
            }
        }
      }
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .navigationTitle("Compte")
    }
  }
}
