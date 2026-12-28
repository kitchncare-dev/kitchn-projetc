import KitchnCore
import SwiftUI

/// Horaires habituels et absences du technicien, à l'heure de Paris.
struct ScheduleView: View {
  @State private var screen: ScheduleScreen
  @State private var isAddingTimeOff = false

  init(session: AppSession) {
    _screen = State(initialValue: ScheduleScreen(session: session))
  }

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .navigationTitle("Horaires et absences")
      .navigationBarTitleDisplayMode(.inline)
      .environment(\.timeZone, .paris)
      .environment(\.calendar, .paris)
      .task { await screen.refresh() }
      .sheet(isPresented: $isAddingTimeOff) { TimeOffFormView(screen: screen) }
  }

  @ViewBuilder private var content: some View {
    switch screen.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .failed(let message):
      LoadFailure(message: message) { await screen.refresh() }
    case .loaded:
      List {
        if !screen.canEdit {
          Text("Votre profil ne peut pas être modifié. Consultez votre dossier sur le site.")
        }
        hours
          .disabled(!screen.canEdit || screen.isSaving)
        timeOff
      }
      .scrollContentBackground(.hidden)
      .refreshable { await screen.refresh() }
    }
  }

  @ViewBuilder private var hours: some View {
    Section {
      Toggle("Je prends des interventions", isOn: $screen.isAvailable)
    } footer: {
      Text("Désactivé, vous ne recevez plus de propositions.")
    }
    Section {
      Picker("Horaires habituels", selection: $screen.hasFixedHours) {
        Text("À toute heure").tag(false)
        Text("Horaires fixes").tag(true)
      }
      .pickerStyle(.inline)
      .labelsHidden()
    } header: {
      Text("Horaires habituels")
    } footer: {
      Text(
        screen.hasFixedHours
          ? "Les demandes vous sont proposées pendant vos plages, heure de Paris."
          : "Les demandes vous sont proposées jour et nuit.")
    }
    if screen.hasFixedHours {
      ForEach(Weekday.allCases, id: \.self) { DaySection(screen: screen, day: $0) }
    }
    Section {
      if let error = screen.error { FormError(message: error) }
      if screen.hasChanges || screen.isSaving {
        PrimaryButton("Enregistrer les horaires", isRunning: screen.isSaving) {
          await screen.save()
        }
      } else if screen.isSaved {
        Label("Horaires enregistrés", systemImage: "checkmark")
      }
    }
  }

  private var timeOff: some View {
    Section {
      if screen.timeOff.isEmpty {
        Text("Aucune absence prévue.")
          .foregroundStyle(Color(.inkMuted))
      }
      ForEach(screen.timeOff) { TimeOffRow(screen: screen, timeOff: $0) }
      if let error = screen.timeOffError, !isAddingTimeOff { FormError(message: error) }
      if screen.canEdit {
        Button("Ajouter une absence") { isAddingTimeOff = true }
          .frame(minHeight: 44)
      }
    } header: {
      Text("Absences")
    } footer: {
      Text("Aucune demande ne vous est proposée pendant une absence.")
    }
  }
}

/// Un jour : fermé, ou ouvert avec une à trois plages.
private struct DaySection: View {
  @Bindable var screen: ScheduleScreen
  let day: Weekday

  var body: some View {
    Section {
      Toggle(day.label, isOn: isOpen)
      ForEach($screen.slots) { $slot in
        if slot.weekday == day {
          HStack(spacing: 8) {
            DatePicker(
              "\(day.label), début", selection: $slot.startTime, displayedComponents: .hourAndMinute
            )
            .labelsHidden()
            Text("à")
              .accessibilityHidden(true)
            DatePicker(
              "\(day.label), fin", selection: $slot.endTime, displayedComponents: .hourAndMinute
            )
            .labelsHidden()
            Spacer()
            Button("Retirer cette plage", systemImage: "minus.circle") {
              screen.removeSlot(slot.id)
            }
            .labelStyle(.iconOnly)
            .buttonStyle(.borderless)
            .frame(width: 44, height: 44)
          }
          .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
        }
      }
      if let problem = screen.problem(day) {
        Label(problem, systemImage: "exclamationmark.circle")
          .font(.subheadline)
          .foregroundStyle(Color(.danger))
      }
      if screen.canAddSlot(day) {
        Button("Ajouter une plage") { screen.addSlot(day) }
          .frame(minHeight: 44)
          .accessibilityLabel("Ajouter une plage le \(day.label.lowercased())")
      }
    }
  }

  private var isOpen: Binding<Bool> {
    Binding {
      screen.isOpen(day)
    } set: {
      screen.set(day, isOpen: $0)
    }
  }
}

private struct TimeOffRow: View {
  let screen: ScheduleScreen
  let timeOff: TimeOff
  @State private var isCancelling = false

  var body: some View {
    HStack(spacing: 12) {
      VStack(alignment: .leading, spacing: 2) {
        Text(timeOff.period)
        if let reason = timeOff.reason {
          Text(reason)
            .font(.subheadline)
            .foregroundStyle(Color(.inkMuted))
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      if screen.canEdit {
        Button("Retirer") { isCancelling = true }
          .buttonStyle(.borderless)
          .frame(minHeight: 44)
          .disabled(screen.isChangingTimeOff)
          .accessibilityLabel("Retirer l'absence \(timeOff.period)")
          .alert("Retirer cette absence ?", isPresented: $isCancelling) {
            Button("Retirer", role: .destructive) {
              Task { await screen.cancelTimeOff(timeOff.id) }
            }
            Button("Retour", role: .cancel) {}
          } message: {
            Text("Vous pourrez de nouveau recevoir des propositions sur cette période.")
          }
      }
    }
  }
}

/// Nouvelle absence, en journées entières. Présentée en feuille.
private struct TimeOffFormView: View {
  let screen: ScheduleScreen
  @State private var first = Date.current
  @State private var last = Date.current
  @State private var reason = ""
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      Form {
        Section {
          DatePicker(
            "Premier jour", selection: $first, in: Date.current..., displayedComponents: .date
          )
          .onChange(of: first) { _, first in last = max(first, last) }
          DatePicker("Dernier jour", selection: $last, in: first..., displayedComponents: .date)
        }
        Section("Motif (facultatif)") {
          TextField("Congés, formation", text: $reason)
            .accessibilityLabel("Motif, facultatif")
        }
        Section {
          if let error = screen.timeOffError { FormError(message: error) }
          PrimaryButton("Ajouter l'absence", isRunning: screen.isChangingTimeOff) {
            if await screen.addTimeOff(from: first, to: last, reason: reason) { dismiss() }
          }
        }
      }
      .scrollContentBackground(.hidden)
      .background(Color(.paper))
      .navigationTitle("Nouvelle absence")
      .navigationBarTitleDisplayMode(.inline)
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button("Fermer") { dismiss() }
            .disabled(screen.isChangingTimeOff)
        }
      }
    }
    .environment(\.timeZone, .paris)
    .environment(\.calendar, .paris)
    .interactiveDismissDisabled(screen.isChangingTimeOff)
  }
}
