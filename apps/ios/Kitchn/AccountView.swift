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
        if account.spaces.count > 1 {
          Section {
            Picker("Espace affiché", selection: $space) {
              ForEach(account.spaces, id: \.self) { Text($0.label) }
            }
          }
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

  private var activity: some View {
    Section("Mon activité") {
      NavigationLink {
        DossierView(session: session)
      } label: {
        Label("Mon dossier", systemImage: "doc.text")
      }
      NavigationLink {
        ScheduleView(session: session)
      } label: {
        Label("Horaires et absences", systemImage: "clock")
      }
      NavigationLink {
        ZoneView(session: session)
      } label: {
        Label("Zone d'intervention", systemImage: "map")
      }
      NavigationLink {
        SkillsView(session: session)
      } label: {
        Label("Compétences", systemImage: "wrench.and.screwdriver")
      }
      NavigationLink {
        ReviewListView(session: session)
      } label: {
        Label("Avis reçus", systemImage: "star")
      }
      if let team = account.organizations.first(where: \.managesTeam) {
        NavigationLink {
          TeamView(session: session, organizationID: team.id)
        } label: {
          Label("Mon équipe", systemImage: "person.2")
        }
      }
    }
  }
}
