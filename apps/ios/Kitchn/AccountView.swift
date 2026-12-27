import KitchnCore
import SwiftUI

/// Compte de la personne connectée. Seul écran d'un technicien tant que son espace n'est pas construit.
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
        Section {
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
        } header: {
          Text("Organisations")
        } footer: {
          if account.hasTechnicianSpace {
            Text("L'espace technicien n'est pas encore dans l'application : utilisez le site.")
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
