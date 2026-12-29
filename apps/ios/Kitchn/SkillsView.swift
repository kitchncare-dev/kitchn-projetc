import KitchnCore
import SwiftUI

/// Compétences du technicien : catégories du catalogue, puis types d'équipement précis.
struct SkillsView: View {
  @State private var screen: SkillsScreen

  init(session: AppSession) {
    _screen = State(initialValue: SkillsScreen(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Compétences")
      .navigationBarTitleDisplayMode(.inline)
      .task { await screen.refresh() }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      LoadingScreen()
    case .failed(let message):
      FailureScreen(message: message) { await screen.refresh() }
    case .loaded:
      Screen {
        if !screen.canEdit { LockedProfileNotice() }
        choices
          .disabled(!screen.canEdit || screen.isSaving)
      }
      .scrollDismissesKeyboard(.immediately)
      .refreshable { await screen.refresh() }
    }
  }

  @ViewBuilder private var choices: some View {
    // En haut : la liste des types peut être longue
    SaveSection(
      title: "Enregistrer les compétences", saved: "Compétences enregistrées",
      error: screen.error, hasChanges: screen.hasChanges, isSaving: screen.isSaving,
      isSaved: screen.isSaved
    ) { await screen.save() }
    Section {
      if screen.rows.isEmpty {
        Text("Le catalogue est vide pour le moment.")
          .foregroundStyle(Color(.inkMuted))
      }
      ForEach(screen.rows) { row in
        let isCovered = screen.isCovered(row.category)
        ChoiceRow(
          title: row.category.name, detail: isCovered ? "Compris dans la famille cochée" : nil,
          isChosen: screen.isChosen(row.category)
        ) {
          screen.set(row.category, isChosen: $0)
        }
        .disabled(isCovered)
        .padding(.leading, CGFloat(row.depth) * 20)
        .ruled()
      }
    } header: {
      Text("Catégories")
    } footer: {
      if screen.isEmpty { Text("Sans compétence, aucune demande ne vous est proposée.") }
    }
    if screen.hasRemainingTypes {
      Section {
        LabeledField("Rechercher un type") {
          TextField("Friteuse, four mixte", text: $screen.search)
            .autocorrectionDisabled()
            .submitLabel(.search)
        }
      } header: {
        Text("Types précis")
      }
      Section {
        if screen.shownTypes.isEmpty {
          Text("Aucun type ne correspond.")
            .foregroundStyle(Color(.inkMuted))
        }
        ForEach(screen.shownTypes) { type in
          ChoiceRow(title: type.name, detail: nil, isChosen: screen.isChosen(type)) {
            screen.set(type, isChosen: $0)
          }
          .ruled()
        }
      } footer: {
        Text("Pour un équipement que vous maîtrisez en dehors des catégories cochées.")
      }
    }
  }
}

/// Ligne à cocher.
private struct ChoiceRow: View {
  let title: String
  let detail: String?
  let isChosen: Bool
  let choose: @MainActor (Bool) -> Void

  var body: some View {
    Button {
      choose(!isChosen)
    } label: {
      HStack(spacing: 12) {
        Image(systemName: isChosen ? "checkmark.square.fill" : "square")
          .font(.title3)
          .foregroundStyle(isChosen ? Color.accentColor : Color(.fieldLine))
          .accessibilityHidden(true)
        VStack(alignment: .leading, spacing: 2) {
          Text(title)
            .foregroundStyle(Color(.ink))
          if let detail {
            Text(detail)
              .font(.meta)
              .foregroundStyle(Color(.inkMuted))
          }
        }
        .multilineTextAlignment(.leading)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .frame(minHeight: 44)
      .contentShape(.rect)
    }
    .buttonStyle(.plain)
    .accessibilityAddTraits(isChosen ? .isSelected : [])
  }
}
