import KitchnCore
import SwiftUI

/// Avis sur l'intervention clôturée, présenté en feuille au-dessus du suivi.
struct ReviewView: View {
  let screen: RequestScreen
  let technician: String
  let notice: String
  @State private var draft = ReviewDraft()
  @State private var isMissingRating = false
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section {
          StarPicker(title: "Ponctualité", rating: $draft.punctuality)
          StarPicker(title: "Efficacité et compétence", rating: $draft.competence)
        } header: {
          Text("L'intervention de \(technician)")
        }
        Section("Commentaire (facultatif)") {
          TextField("Commentaire", text: $draft.comment, axis: .vertical)
            .lineLimit(4...10)
            .accessibilityLabel("Commentaire, facultatif")
        }
        Section {
          if isMissingRating, !draft.isComplete {
            FormError(message: "Choisissez une note pour la ponctualité et pour l'efficacité.")
          }
          if let error = screen.decisionError { FormError(message: error) }
          PrimaryButton("Envoyer mon avis", isRunning: screen.isDeciding) {
            isMissingRating = !draft.isComplete
            guard draft.isComplete else { return }
            if await screen.decide(.review(draft)) { dismiss() }
          }
        } footer: {
          Text(notice)
        }
      }
      .scrollContentBackground(.hidden)
      .scrollDismissesKeyboard(.interactively)
      .background(Color(.paper))
      .navigationTitle("Votre avis")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(screen.isDeciding)
        }
      }
    }
    .interactiveDismissDisabled(screen.isDeciding || draft != ReviewDraft())
  }
}

private struct StarPicker: View {
  let title: String
  @Binding var rating: Int

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text(title)
        .accessibilityHidden(true)
      HStack(spacing: 0) {
        ForEach(1...5, id: \.self) { value in
          Button {
            rating = value
          } label: {
            Image(systemName: value <= rating ? "star.fill" : "star")
              .font(.title2)
              .foregroundStyle(value <= rating ? Color(.ink) : Color(.inkMuted))
              .frame(width: 48, height: 48)
              .contentShape(.rect)
          }
          // Sans ce style, un appui sur la ligne déclenche tous ses boutons
          .buttonStyle(.plain)
          .accessibilityLabel("\(title) : \(value) sur 5")
          .accessibilityAddTraits(value == rating ? .isSelected : [])
        }
      }
    }
  }
}

/// Note déjà donnée.
struct StarRating: View {
  let title: String
  let rating: Int

  var body: some View {
    LabeledContent(title) {
      HStack(spacing: 2) {
        ForEach(1...5, id: \.self) { Image(systemName: $0 <= rating ? "star.fill" : "star") }
      }
      .foregroundStyle(Color(.ink))
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(title)
    .accessibilityValue("\(rating) sur 5")
  }
}
