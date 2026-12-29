import KitchnCore
import SwiftUI

/// Compte de la personne connectée.
struct AccountView: View {
  let session: AppSession
  let account: Account
  var isTechnician = false
  /// Espace affiché, gardé sur l'appareil (`RootView`)
  @AppStorage("space") private var space = Space.customer
  @State private var isConfirmingSignOut = false

  var body: some View {
    NavigationStack {
      Screen {
        HStack(spacing: 16) {
          Avatar(name: account.user.fullName)
          VStack(alignment: .leading, spacing: 2) {
            Text(account.user.fullName)
              .font(.panelTitle)
            Text(account.user.email)
              .font(.meta)
              .foregroundStyle(Color(.inkMuted))
            if !account.user.emailVerified {
              Text("E-mail non vérifié")
                .font(.metaEmphasis)
                .foregroundStyle(Color.accentColor)
            }
          }
        }
        .accessibilityElement(children: .combine)
        .bare()
        if account.spaces.count > 1 {
          Tabs(
            "Espace affiché", selection: $space, options: account.spaces, title: { $0.label })
        }
        if isTechnician { activity }
        Section("Organisations") {
          if account.organizations.isEmpty {
            Text("Aucune organisation")
              .foregroundStyle(Color(.inkMuted))
          }
          ForEach(account.organizations) { organization in
            VStack(alignment: .leading, spacing: 4) {
              Text(organization.name)
                .font(.emphasis)
              Text("\(organization.spaceLabel) · \(organization.roleLabel)")
                .font(.meta)
                .foregroundStyle(Color(.inkMuted))
            }
            .accessibilityElement(children: .combine)
            .ruled()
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
            .bare()
        }
      }
      .background(Color(.paper))
      .navigationTitle("Compte")
    }
  }

  private var activity: some View {
    Section("Mon activité") {
      LazyVGrid(columns: [GridItem(spacing: 12), GridItem()], spacing: 12) {
        tile("Mon dossier", icon: "doc.text") { DossierView(session: session) }
        tile("Horaires et absences", icon: "clock") { ScheduleView(session: session) }
        tile("Zone d'intervention", icon: "map") { ZoneView(session: session) }
        tile("Compétences", icon: "wrench.and.screwdriver") { SkillsView(session: session) }
        tile("Avis reçus", icon: "star") { ReviewListView(session: session) }
        if let team = account.organizations.first(where: \.managesTeam) {
          tile("Mon équipe", icon: "person.2") {
            TeamView(session: session, organizationID: team.id)
          }
        }
      }
      .bare()
    }
  }

  private func tile(
    _ title: String, icon: String, @ViewBuilder destination: @escaping () -> some View
  ) -> some View {
    NavigationLink(destination: destination) {
      VStack(alignment: .leading, spacing: 12) {
        Image(systemName: icon)
          .font(.title3)
          .foregroundStyle(Color.accentColor)
          .accessibilityHidden(true)
        Spacer(minLength: 0)
        Text(title)
          .font(.emphasis)
          .multilineTextAlignment(.leading)
          .foregroundStyle(Color(.ink))
      }
      .frame(maxWidth: .infinity, minHeight: 84, alignment: .leading)
      .padding(16)
      .panel()
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
  }
}
